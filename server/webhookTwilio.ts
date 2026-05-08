/**
 * Webhook para receber mensagens do Twilio WhatsApp Business — Agente v2
 *
 * Máquina de estados da conversa (sessionState):
 *   "awaiting_name"  → primeiro contato, aguardando nome completo (≥5 chars)
 *   "awaiting_cpf"   → nome coletado, aguardando CPF válido (11 dígitos)
 *   "ready"          → cadastro completo, pode enviar exames
 *   "waiting_more"   → arquivo recebido, aguardando SIM/NÃO para mais arquivos
 *
 * Novidades em relação ao v1:
 *   - Coleta CPF após o nome para desambiguação de identidade
 *   - Validação síncrona de formato e tamanho ANTES de responder ao paciente
 *   - Resposta imediata via TwiML a cada arquivo (sem debounce)
 *   - Pergunta "á mais arquivos?" após cada recebimento
 *   - Estados SIM/NÃO para agrupamento de múltiplos arquivos em sessão
 *   - Encerramento automático de sessão por timeout (30 min)
 *   - Limite de 3 tentativas de CPF inválido
 *
 * Segurança:
 *   - Validação de assinatura HMAC-SHA1 do Twilio (X-Twilio-Signature)
 *   - Apenas tipos de arquivo aceitos (PDF, JPG, PNG)
 *   - Limite de tamanho de arquivo
 *   - Logs de auditoria em cada etapa
 */

import { Request, Response, Router } from "express";
import twilio from "twilio";
import { registerExam } from "./examService";
import {
  getPatientSession,
  updateExamsPatientName,
  upsertPatientSession,
  getDoctorConfig,
  createAiConversationLog,
} from "./db";
import { getAIResponse } from "./geminiAgent";

const router = Router();

// ── Constantes ─────────────────────────────────────────────────────────────────────────────────

const SESSION_TIMEOUT_MS  = 30 * 60 * 1000; // 30 minutos
const MAX_CPF_ATTEMPTS    = 3;
const ACCEPTED_MIME_TYPES = ["application/pdf", "image/jpeg", "image/png"];

// ── Utilitários ────────────────────────────────────────────────────────────────

/**
 * Valida CPF usando o algoritmo oficial dos dígitos verificadores.
 */
export function validarCPF(cpf: string): boolean {
  const n = cpf.replace(/\D/g, "");
  if (n.length !== 11) return false;
  if (/^(\d)\1{10}$/.test(n)) return false;
  const calc = (base: string, peso: number): number => {
    const s = base.split("").reduce((a, d, i) => a + parseInt(d) * (peso - i), 0);
    const r = s % 11;
    return r < 2 ? 0 : 11 - r;
  };
  const d1 = calc(n.slice(0, 9), 10);
  const d2 = calc(n.slice(0, 10), 11);
  return parseInt(n[9]) === d1 && parseInt(n[10]) === d2;
}

/**
 * Mensagem pré-preenchida do QR Code — deve ser tratada como primeiro contato,
 * não como nome do paciente.
 */
export const QR_CODE_PREFILLED_MESSAGE = "siga as instrucoes para enviar seus exames para o dr. zacher de maneira segura";

/** Saudações e palavras comuns que não são nomes válidos */
const SAUDACOES_BLOQUEADAS = [
  "ola", "oi", "bom dia", "boa tarde", "boa noite", "boas",
  "hello", "hi", "hey", "tudo bem", "tudo bom", "ok", "okay",
  "sim", "nao", "nao", "obrigado", "obrigada", "valeu", "vlw",
  "opa", "eai", "e ai", "ae", "opa", "boa", "blz", "beleza",
  "quero enviar", "enviar exame", "exame", "teste", "test",
];

/**
 * Verifica se o texto é uma saudação ou palavra comum (não é um nome).
 */
function isSaudacao(text: string): boolean {
  const normalizado = text
    .toLowerCase()
    .trim()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  return SAUDACOES_BLOQUEADAS.some(s => normalizado === s || normalizado.startsWith(s + " ") && normalizado.length < s.length + 4);
}

/**
 * Verifica se o texto é a mensagem pré-preenchida do QR Code.
 * Essa mensagem não deve ser interpretada como nome do paciente.
 */
export function isQrCodeMessage(text: string): boolean {
  const normalizado = text
    .toLowerCase()
    .trim()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  // Verifica se começa com os primeiros 30 caracteres da mensagem do QR Code
  return normalizado.startsWith(QR_CODE_PREFILLED_MESSAGE.substring(0, 30));
}

/**
 * Normaliza nome: capitaliza cada palavra, remove espaços extras.
 */
function normalizeName(raw: string): string {
  return raw
    .trim()
    .replace(/\s+/g, " ")
    .split(" ")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(" ");
}

/**
 * Verifica se o texto é uma confirmação positiva (SIM).
 */
function isSim(text: string): boolean {
  return /^s(im)?$/i.test(text.trim().normalize("NFD").replace(/[\u0300-\u036f]/g, ""));
}

/**
 * Verifica se o texto é uma negação (NÃO).
 */
function isNao(text: string): boolean {
  return /^n(a[o~]o?|ao|ão)?$/i.test(text.trim().normalize("NFD").replace(/[\u0300-\u036f]/g, ""));
}

/**
 * Verifica se a sessão expirou por timeout.
 */
function sessaoExpirou(updatedAt: Date): boolean {
  return Date.now() - new Date(updatedAt).getTime() > SESSION_TIMEOUT_MS;
}

/**
 * Valida a assinatura do Twilio para garantir que a requisição é legítima.
 */
function validateTwilioSignature(req: Request): boolean {
  const authToken = process.env.TWILIO_AUTH_TOKEN;
  if (!authToken) {
    console.warn("[Webhook] TWILIO_AUTH_TOKEN não configurado — validação desabilitada.");
    return true;
  }

  const twilioSignature = req.headers["x-twilio-signature"] as string;
  if (!twilioSignature) {
    console.warn("[Webhook] Header X-Twilio-Signature ausente — requisição rejeitada.");
    return false;
  }

  const forwardedProto = (req.headers["x-forwarded-proto"] as string)?.split(",")[0]?.trim();
  const forwardedHost  = (req.headers["x-forwarded-host"] as string)?.split(",")[0]?.trim();
  const host = req.headers["host"];
  const path = req.originalUrl;

  // URL base configurável via variável de ambiente (para VPS/produção)
  const webhookBaseUrl = process.env.WEBHOOK_BASE_URL;
  const urlVariants = [
    // URL configurada explicitamente via env var (mais confiável)
    webhookBaseUrl ? `${webhookBaseUrl}${path}` : null,
    // URLs dinâmicas baseadas nos headers do proxy reverso
    forwardedProto && forwardedHost ? `${forwardedProto}://${forwardedHost}${path}` : null,
    forwardedHost ? `https://${forwardedHost}${path}` : null,
    forwardedProto && host ? `${forwardedProto}://${host}${path}` : null,
    host ? `https://${host}${path}` : null,
    // URL legada do Manus (mantida para compatibilidade)
    "https://examportal-ze9lozzd.manus.space/api/webhook/twilio",
  ].filter(Boolean) as string[];

  const uniqueUrls = Array.from(new Set(urlVariants));

  // Log de diagnóstico (remover após confirmar funcionamento)
  console.log(`[Webhook] Headers: proto=${forwardedProto} host=${forwardedHost} x-host=${host} path=${path}`);
  console.log(`[Webhook] Testando ${uniqueUrls.length} URLs:`, uniqueUrls);

  for (const url of uniqueUrls) {
    try {
      if (twilio.validateRequest(authToken, twilioSignature, url, req.body)) {
        console.log(`[Webhook] Assinatura válida para URL: ${url}`);
        return true;
      }
    } catch (_) { /* continua */ }
  }

  console.warn(`[Webhook] Assinatura Twilio inválida em todas as ${uniqueUrls.length} variações.`);
  return false;
}

/** Gera resposta TwiML */
function twiml(message: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?>\n<Response>\n  <Message>${message}</Message>\n</Response>`;
}

// ── Handler principal ──────────────────────────────────────────────────────────

router.post("/twilio", async (req: Request, res: Response) => {
  if (!validateTwilioSignature(req)) {
    res.status(403).send("Forbidden");
    return;
  }

  const {
    MessageSid,
    From,
    Body,
    NumMedia,
    MediaUrl0,
    MediaContentType0,
    MediaSize0,
  } = req.body;

  const numMedia  = parseInt(NumMedia ?? "0", 10);
  const ipAddress = (req.headers["x-forwarded-for"] as string)?.split(",")[0]?.trim() ?? req.ip;
  const bodyText  = (Body ?? "").trim();

  res.set("Content-Type", "text/xml");

  // ── Carregar sessão e configuração ─────────────────────────────────────────
  const [session, config] = await Promise.all([
    getPatientSession(From),
    getDoctorConfig(),
  ]);

  const maxFileSize    = config?.maxFileSizeBytes ?? 10 * 1024 * 1024;
  const doctorName     = config?.doctorName ?? "Dr. Zacher";
  // Determinar o estado efetivo da sessão:
  // - Sessões legadas (state='named', sessionState=null/undefined) sem CPF → awaiting_cpf
  // - Sessões legadas (state='named', sessionState=null/undefined) com CPF → ready
  // - Sessões novas: usar sessionState salvo
  const rawSessionState = (session as any)?.sessionState;
  const hasCpf = !!(session as any)?.cpf;
  const isLegacySession = session && (!rawSessionState || rawSessionState === "awaiting_name") && session.state === "named";
  let sessionState: string;
  if (!session) {
    sessionState = "awaiting_name";
  } else if (isLegacySession) {
    sessionState = hasCpf ? "ready" : "awaiting_cpf";
    // Migrar sessão legada para o novo estado no banco (em background)
    setImmediate(async () => {
      await upsertPatientSession(From, { sessionState: hasCpf ? "ready" : "awaiting_cpf" });
    });
  } else {
    sessionState = rawSessionState ?? "awaiting_name";
  }
  const patientName    = session?.patientName ?? null;
  const cpfAttempts    = (session as any)?.cpfAttempts ?? 0;
  const examsInSession = (session as any)?.examsInSession ?? 0;
  const updatedAt      = session?.updatedAt;

  // ── Verificar timeout de sessão ────────────────────────────────────────────
  if (session && sessionState === "waiting_more" && updatedAt && sessaoExpirou(updatedAt)) {
    console.log(`[Webhook] Sessão expirada para ${From} — encerrando automaticamente.`);
    await upsertPatientSession(From, {
      sessionState: "ready",
      examsInSession: 0,
    } as any);
    res.send(twiml(
      `⏰ Sua sessão expirou por inatividade.\n\nSeus exames foram encaminhados ao ${doctorName} com segurança. Você receberá uma resposta em breve.\n\nSe precisar enviar mais exames, é só enviar o arquivo.`
    ));
    return;
  }

  // ══════════════════════════════════════════════════════════════════════════
  // CASO A: Mensagem COM arquivo
  // ══════════════════════════════════════════════════════════════════════════
  if (numMedia > 0 && MediaUrl0) {

    // Paciente sem cadastro completo não pode enviar arquivo ainda
    if (!session || sessionState === "awaiting_name") {
      await upsertPatientSession(From, { state: "new", sessionState: "awaiting_name" } as any);
      res.send(twiml(
        `Olá! Antes de enviar seu exame, preciso identificar você.\n\nPor favor, responda com seu *nome completo*:`
      ));
      return;
    }

    if (sessionState === "awaiting_cpf") {
      res.send(twiml(
        `Olá, ${patientName}! Antes de enviar o exame, preciso confirmar seu CPF.\n\nPor favor, envie seus *11 números do CPF* (sem pontos ou traços):`
      ));
      return;
    }

    // ── Validação síncrona de formato ──────────────────────────────────────
    const mimeType = (MediaContentType0 ?? "").toLowerCase();
    if (!ACCEPTED_MIME_TYPES.includes(mimeType)) {
      res.send(twiml(
        `❌ Formato não aceito: *${mimeType || "desconhecido"}*.\n\nPor favor, envie o exame em um dos formatos aceitos:\n• PDF\n• JPG / JPEG\n• PNG`
      ));
      return;
    }

    // ── Validação síncrona de tamanho ──────────────────────────────────────
    const fileSize = parseInt(MediaSize0 ?? "0", 10);
    const maxMB    = Math.round(maxFileSize / (1024 * 1024));
    if (fileSize > maxFileSize) {
      res.send(twiml(
        `❌ Arquivo muito grande (${Math.round(fileSize / (1024 * 1024))} MB).\n\nO limite é de *${maxMB} MB*. Por favor, comprima o arquivo e envie novamente.`
      ));
      return;
    }

    // ── Arquivo válido: resposta imediata via TwiML (sem debounce) ─────────────────────────────────
    // Cada arquivo recebido gera uma resposta imediata com a pergunta "deseja enviar mais?".
    // O registro no banco ocorre em background (setImmediate) sem bloquear a resposta.
    const novoContador = examsInSession + 1;
    const greeting = patientName ? `, ${patientName}` : "";

    // Responder imediatamente via TwiML
    res.send(twiml(
      `✅ Exame recebido com sucesso${greeting}!\n\nVocê tem mais algum arquivo para enviar?\n\nResponda *SIM* para enviar mais ou *NÃO* para encerrar.`
    ));

    // Registrar exame e atualizar sessão em background
    setImmediate(async () => {
      await Promise.all([
        registerExam({
          messageSid: MessageSid,
          from: From,
          body: Body ?? "",
          mediaUrl: MediaUrl0,
          mediaContentType: MediaContentType0,
          numMedia,
          patientName: patientName ?? undefined,
        }, ipAddress)
          .then((examId) => console.log(`[Webhook v2] Exame #${examId} registrado para ${From} (${patientName ?? "sem nome"}) — aguardando download sob demanda`))
          .catch((error: any) => console.error(`[Webhook v2] Erro ao registrar exame de ${From}:`, error?.message)),
        upsertPatientSession(From, {
          sessionState: "waiting_more",
          examsInSession: novoContador,
        } as any),
      ]);
    });

    return;
  }

  // ══════════════════════════════════════════════════════════════════════════
  // CASO B: Mensagem de TEXTO (sem arquivo)
  // ══════════════════════════════════════════════════════════════════════════

  // ── Estado: aguardando nome ────────────────────────────────────────────
  if (!session || sessionState === "awaiting_name") {
    // Textos muito curtos, URLs, saudações, mensagem do QR Code ou vazios não são aceitos como nome
    const isValidName =
      bodyText.length >= 5 &&
      bodyText.length <= 100 &&
      !bodyText.startsWith("http") &&
      /[a-zA-ZÀ-ÿ]/.test(bodyText) &&
      !isSaudacao(bodyText) &&
      !isQrCodeMessage(bodyText) &&  // ignora mensagem pré-preenchida do QR Code
      bodyText.trim().split(" ").length >= 2; // exige pelo menos nome e sobrenome

    if (!isValidName) {
      await upsertPatientSession(From, { state: "new", sessionState: "awaiting_name" } as any);
      // ── Boas-vindas com IA (se habilitada) ou mensagem fixa ──────────────────
      // A IA gera uma mensagem de boas-vindas personalizada quando o paciente
      // envia uma saudação ou mensagem genérica. O fluxo de coleta de nome
      // continua igual independente da IA estar ativa ou não.
      const isGreeting = bodyText.length === 0 || isSaudacao(bodyText) || isQrCodeMessage(bodyText);
      let welcomeMsg: string | null = null;
      if (isGreeting) {
        welcomeMsg = await getAIResponse({
          aiEnabled: config?.aiEnabled ?? 0,
          geminiApiKey: config?.geminiApiKey,
          doctorName,
          aiClinicInfo: config?.aiClinicInfo,
          userMessage: bodyText || "olá",
          systemContext: `O paciente acabou de iniciar a conversa com uma saudação ou mensagem genérica. Responda com uma mensagem de boas-vindas calorosa e profissional, apresente o canal seguro de envio de exames do consultório do ${doctorName}, e peça que o paciente responda com seu nome completo para começar o processo. Seja breve (máximo 3 linhas).`,
        });
      }
      const fallbackMsg = `Olá! Bem-vindo ao canal seguro do consultório do *${doctorName}*. 👋\n\nPara identificar seu exame corretamente, por favor responda com seu *nome completo*:`;
      const finalWelcomeMsg = welcomeMsg ?? fallbackMsg;
      // Registrar log de conversa (apenas para saudações/mensagens genéricas)
      if (isGreeting) {
        setImmediate(() => createAiConversationLog({
          patientPhone: From,
          patientName: patientName ?? undefined,
          userMessage: bodyText || "(saudação)",
          botResponse: finalWelcomeMsg,
          wasAiResponse: welcomeMsg ? 1 : 0,
          sessionState: "awaiting_name",
        } as any));
      }
      res.send(twiml(finalWelcomeMsg));
      return;
    }

    // Nome válido: salvar e pedir CPF
    const nome = normalizeName(bodyText);
    await upsertPatientSession(From, {
      patientName: nome,
      state: "named",
      sessionState: "awaiting_cpf",
      cpfAttempts: 0,
    } as any);
    await updateExamsPatientName(From, nome);
    console.log(`[Webhook v2] Nome coletado para ${From}: ${nome}`);

    res.send(twiml(
      `Obrigado, *${nome}*! 😊\n\nAgora, para confirmar sua identidade, envie seus *11 números do CPF* (sem pontos ou traços):\n\nExemplo: 52998224725`
    ));
    return;
  }

  // ── Estado: aguardando CPF ─────────────────────────────────────────────────
  if (sessionState === "awaiting_cpf") {
    const cpfDigitos = bodyText.replace(/\D/g, "");

    if (validarCPF(cpfDigitos)) {
      // CPF válido: avançar para ready
      await upsertPatientSession(From, {
        cpf: cpfDigitos,
        sessionState: "ready",
        cpfAttempts: 0,
      } as any);
      console.log(`[Webhook v2] CPF coletado para ${From}: ${cpfDigitos}`);

      res.send(twiml(
        `✅ Cadastro confirmado, *${patientName}*!\n\nAgora você pode enviar seu exame diretamente nesta conversa.\n\n📋 Formatos aceitos: PDF, JPG, PNG\n📦 Tamanho máximo: ${Math.round(maxFileSize / (1024 * 1024))} MB`
      ));
      return;
    }

    // CPF inválido
    const novasAttempts = cpfAttempts + 1;

    if (novasAttempts >= MAX_CPF_ATTEMPTS) {
      // Limite de tentativas atingido
      await upsertPatientSession(From, {
        sessionState: "awaiting_name",
        patientName: null,
        cpf: null,
        cpfAttempts: 0,
        state: "new",
      } as any);
      res.send(twiml(
        `❌ Número de tentativas excedido.\n\nPor favor, entre em contato diretamente com o consultório para regularizar seu cadastro.\n\nSe preferir tentar novamente, envie seu *nome completo* para reiniciar.`
      ));
      return;
    }

    await upsertPatientSession(From, { cpfAttempts: novasAttempts } as any);
    const restantes = MAX_CPF_ATTEMPTS - novasAttempts;
    res.send(twiml(
      `❌ CPF inválido. Por favor, verifique e envie novamente os *11 números* sem pontos ou traços.\n\n(${restantes} tentativa${restantes > 1 ? "s" : ""} restante${restantes > 1 ? "s" : ""})`
    ));
    return;
  }

  // ── Estado: waiting_more — aguardando SIM ou NÃO ──────────────────────────
  if (sessionState === "waiting_more") {
    const normalizado = bodyText.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

    if (isSim(bodyText)) {
      res.send(twiml(
        `📎 Pode enviar o próximo arquivo!\n\nEnvie o exame (PDF, JPG ou PNG, máximo ${Math.round(maxFileSize / (1024 * 1024))} MB).`
      ));
      return;
    }

    if (isNao(bodyText)) {
      await upsertPatientSession(From, {
        sessionState: "ready",
        examsInSession: 0,
      } as any);
      res.send(twiml(
        `✅ Perfeito! Seus ${examsInSession} exame${examsInSession > 1 ? "s foram" : " foi"} encaminhado${examsInSession > 1 ? "s" : ""} ao *${doctorName}* com segurança.\n\nVocê receberá uma resposta em breve. 🩺`
      ));
      return;
    }

    // Texto não reconhecido no estado waiting_more — tenta IA, senão fallback
    const aiReplyWaiting = await getAIResponse({
      aiEnabled: config?.aiEnabled ?? 0,
      geminiApiKey: config?.geminiApiKey,
      doctorName,
      aiClinicInfo: config?.aiClinicInfo,
      userMessage: bodyText,
    });
    const finalWaitingMsg = aiReplyWaiting ?? `Você tem mais algum arquivo para enviar?\n\nResponda *SIM* para enviar mais ou *NÃO* para encerrar.`;
    setImmediate(() => createAiConversationLog({
      patientPhone: From,
      patientName: patientName ?? undefined,
      userMessage: bodyText,
      botResponse: finalWaitingMsg,
      wasAiResponse: aiReplyWaiting ? 1 : 0,
      sessionState: "waiting_more",
    } as any));
    res.send(twiml(finalWaitingMsg));
    return;
  }
  // ── Estado: ready — paciente cadastrado enviando texto ────────────────────
  // Tenta resposta da IA; se não disponível, usa mensagem padrão
  const aiReplyReady = await getAIResponse({
    aiEnabled: config?.aiEnabled ?? 0,
    geminiApiKey: config?.geminiApiKey,
    doctorName,
    aiClinicInfo: config?.aiClinicInfo,
    userMessage: bodyText,
  });
  const nome = patientName ? `, ${patientName}` : "";
  const finalReadyMsg = aiReplyReady ?? `Olá${nome}! Para enviar seu exame, envie o arquivo PDF ou imagem (JPG/PNG) diretamente nesta conversa.\n\n📦 Tamanho máximo: ${Math.round(maxFileSize / (1024 * 1024))} MB`;
  setImmediate(() => createAiConversationLog({
    patientPhone: From,
    patientName: patientName ?? undefined,
    userMessage: bodyText,
    botResponse: finalReadyMsg,
    wasAiResponse: aiReplyReady ? 1 : 0,
    sessionState: "ready",
  } as any));
  res.send(twiml(finalReadyMsg));
});;

// ── Health check ───────────────────────────────────────────────────────────────

router.get("/twilio", (_req: Request, res: Response) => {
  res.json({ status: "ok", service: "Portal Seguro de Exames — Webhook Twilio" });
});

export { router as twilioWebhookRouter };
