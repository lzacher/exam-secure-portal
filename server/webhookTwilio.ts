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
 *   - Pergunta "há mais arquivos?" após cada recebimento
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
  logConversation,
} from "./db";

const router = Router();

// ── Cliente Twilio (singleton) ─────────────────────────────────────────────────────────────────
// Instanciado uma única vez no startup para reutilizar a conexão HTTPS em todas as chamadas.
// Instanciar dentro do handler a cada webhook causa overhead de nova conexão (~5-30s extra).
let _twilioClient: ReturnType<typeof twilio> | null = null;
function getTwilioClient() {
  if (!_twilioClient) {
    _twilioClient = twilio(
      process.env.TWILIO_ACCOUNT_SID,
      process.env.TWILIO_AUTH_TOKEN
    );
  }
  return _twilioClient;
}

// ── Constantes ─────────────────────────────────────────────────────────────────────────────────

const SESSION_TIMEOUT_MS  = 30 * 60 * 1000; // 30 minutos
const MAX_CPF_ATTEMPTS    = 3;
const ACCEPTED_MIME_TYPES = ["application/pdf", "image/jpeg", "image/png"];
const DEBOUNCE_MS         = 800; // 0,8 segundos de janela para agrupamento de arquivos simultâneos

// ── Debounce por telefone ───────────────────────────────────────────────────────────────────────────

/**
 * Mapa de timers de debounce por número de telefone.
 * Quando o paciente envia múltiplos arquivos de uma vez, o WhatsApp dispara
 * uma chamada de webhook por arquivo. O debounce agrupa todas as chegadas
 * dentro de DEBOUNCE_MS e envia apenas UMA resposta consolidada.
 */
interface DebounceEntry {
  timer: ReturnType<typeof setTimeout>;
  count: number;          // quantos arquivos chegaram na janela
  patientName: string | null;
  doctorName: string;
  resolve: () => void;    // resolve a promessa do primeiro arquivo
}

const debounceMap = new Map<string, DebounceEntry>();

/**
 * Registra a chegada de um arquivo para um número de telefone.
 * Retorna uma promessa que resolve após DEBOUNCE_MS de silêncio.
 * O campo `isFirst` indica se este é o primeiro arquivo da janela
 * (apenas o primeiro deve enviar a resposta consolidada).
 */
function registerFileArrival(
  phone: string,
  patientName: string | null,
  doctorName: string
): Promise<{ isFirst: boolean; totalCount: () => number }> {
  return new Promise((resolve) => {
    const existing = debounceMap.get(phone);

    if (existing) {
      // Já há uma janela aberta: incrementar contador e reiniciar timer
      clearTimeout(existing.timer);
      existing.count += 1;
      existing.timer = setTimeout(() => {
        debounceMap.delete(phone);
        existing.resolve();
      }, DEBOUNCE_MS);
      // Este arquivo não é o primeiro — não envia resposta
      resolve({ isFirst: false, totalCount: () => existing.count });
    } else {
      // Primeira chegada: criar entrada no mapa
      let resolveFirst: () => void;
      const firstPromise = new Promise<void>((r) => { resolveFirst = r; });

      const entry: DebounceEntry = {
        count: 1,
        patientName,
        doctorName,
        resolve: resolveFirst!,
        timer: setTimeout(() => {
          debounceMap.delete(phone);
          resolveFirst();
        }, DEBOUNCE_MS),
      };
      debounceMap.set(phone, entry);

      // O primeiro arquivo aguarda o debounce e depois envia a resposta
      firstPromise.then(() => {
        resolve({ isFirst: true, totalCount: () => entry.count });
      });
    }
  });
}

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

  const urlVariants = [
    "https://examportal-ze9lozzd.manus.space/api/webhook/twilio",
    forwardedProto && forwardedHost ? `${forwardedProto}://${forwardedHost}${path}` : null,
    forwardedHost ? `https://${forwardedHost}${path}` : null,
    forwardedProto && host ? `${forwardedProto}://${host}${path}` : null,
    host ? `https://${host}${path}` : null,
  ].filter(Boolean) as string[];

  const uniqueUrls = Array.from(new Set(urlVariants));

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
      logConversation({ action: "conv_file_invalid", phone: From, ipAddress, description: `Formato não aceito: ${mimeType || "desconhecido"}` });
      res.send(twiml(
        `❌ Formato não aceito: *${mimeType || "desconhecido"}*.\n\nPor favor, envie o exame em um dos formatos aceitos:\n• PDF\n• JPG / JPEG\n• PNG`
      ));
      return;
    }

    // ── Validação síncrona de tamanho ──────────────────────────────────────
    const fileSize = parseInt(MediaSize0 ?? "0", 10);
    const maxMB    = Math.round(maxFileSize / (1024 * 1024));
    if (fileSize > maxFileSize) {
      logConversation({ action: "conv_file_invalid", phone: From, ipAddress, description: `Arquivo muito grande: ${Math.round(fileSize / (1024 * 1024))} MB (limite: ${maxMB} MB)` });
      res.send(twiml(
        `❌ Arquivo muito grande (${Math.round(fileSize / (1024 * 1024))} MB).\n\nO limite é de *${maxMB} MB*. Por favor, comprima o arquivo e envie novamente.`
      ));
      return;
    }

    // ── Arquivo válido: resposta vazia imediata + debounce para mensagem consolidada ─────
    // O Twilio exige resposta em < 15s. Respondemos vazio agora e enviamos a
    // mensagem ao paciente via Twilio REST API após o debounce.
    const t0 = Date.now();
    console.log(`[TIMING] ⏱ T+0ms — Webhook recebido de ${From} (${MediaContentType0}, ${numMedia} arquivo(s))`);
    logConversation({ action: "conv_file_received", phone: From, ipAddress, description: `Arquivo válido recebido: ${mimeType}, ${Math.round(fileSize / 1024)} KB` });

    // Responder ao Twilio IMEDIATAMENTE — sem nenhum await antes do res.send.
    // O Twilio exige resposta em < 15s. Qualquer await (banco, rede) antes do res.send
    // pode causar timeout e o Twilio reenviar o webhook, criando loop.
    res.send(`<?xml version="1.0" encoding="UTF-8"?><Response></Response>`);
    console.log(`[TIMING] ⏱ T+${Date.now()-t0}ms — TwiML vazio enviado ao Twilio (sem await)`);

    setImmediate(async () => {
      console.log(`[TIMING] ⏱ T+${Date.now()-t0}ms — setImmediate iniciado`);

      // Salvar estado waiting_more ANTES do debounce para evitar condição de corrida.
      // Se o paciente enviar texto durante o debounce, o estado já estará correto.
      await upsertPatientSession(From, {
        sessionState: "waiting_more",
        examsInSession: examsInSession + 1,
      } as any);
      console.log(`[TIMING] ⏱ T+${Date.now()-t0}ms — Estado waiting_more salvo no banco`);

      // Opção C: registerExam é instantâneo (só salva metadados + URL Twilio, sem download).
      // O download acontece sob demanda quando o médico clica em baixar no Dashboard.
      const registerPromise = registerExam({
        messageSid: MessageSid,
        from: From,
        body: Body ?? "",
        mediaUrl: MediaUrl0,
        mediaContentType: MediaContentType0,
        numMedia,
        patientName: patientName ?? undefined,
      }, ipAddress)
        .then((examId) => console.log(`[TIMING] ⏱ T+${Date.now()-t0}ms — registerExam concluído: Exame #${examId}`))
        .catch((error: any) => console.error(`[TIMING] ⏱ T+${Date.now()-t0}ms — registerExam ERRO: ${error?.message}`));

      // Debounce: aguardar janela de 800ms para agrupar múltiplos arquivos
      console.log(`[TIMING] ⏱ T+${Date.now()-t0}ms — registerFileArrival iniciado (debounce 800ms)`);
      logConversation({ action: "conv_debounce_start", phone: From, ipAddress, elapsedMs: Date.now()-t0, description: `Debounce iniciado (${DEBOUNCE_MS}ms)` });
      const { isFirst, totalCount } = await registerFileArrival(From, patientName, doctorName);
      console.log(`[TIMING] ⏱ T+${Date.now()-t0}ms — registerFileArrival concluído (isFirst=${isFirst})`);
      logConversation({ action: "conv_debounce_end", phone: From, ipAddress, elapsedMs: Date.now()-t0, description: `Debounce concluído: ${totalCount()} arquivo(s), isFirst=${isFirst}` });

      if (!isFirst) {
        // Atualizar contador de arquivos (estado já foi salvo como waiting_more antes do debounce)
        const novoContador = examsInSession + totalCount();
        await upsertPatientSession(From, { examsInSession: novoContador } as any);
        console.log(`[TIMING] ⏱ T+${Date.now()-t0}ms — Arquivo secundário registrado, saindo`);
        return;
      }
      // Primeiro arquivo: após debounce (800ms), enviar mensagem consolidada via REST API
      const total = totalCount();
      // Atualizar contador final (estado já foi salvo como waiting_more antes do debounce)
      const novoContador = examsInSession + total;
      await upsertPatientSession(From, { examsInSession: novoContador } as any);

      const greeting = patientName ? `, ${patientName}` : "";
      const quantidadeTexto = total === 1
        ? "Exame recebido com sucesso"
        : `${total} exames recebidos com sucesso`;

      console.log(`[TIMING] ⏱ T+${Date.now()-t0}ms — Enviando resposta WhatsApp ao paciente...`);
      try {
        const twilioClient = getTwilioClient();
        await twilioClient.messages.create({
          from: process.env.TWILIO_WHATSAPP_FROM,
          to: From,
          body: `✅ ${quantidadeTexto}${greeting}!\n\nVocê tem mais algum arquivo para enviar?\n\nResponda *SIM* para enviar mais ou *NÃO* para encerrar.`,
        });
        console.log(`[TIMING] ⏱ T+${Date.now()-t0}ms — ✅ Resposta WhatsApp enviada ao paciente (${total} arquivo(s))`);
        logConversation({ action: "conv_reply_sent", phone: From, ipAddress, elapsedMs: Date.now()-t0, description: `Resposta enviada com sucesso: ${total} arquivo(s) agrupado(s)` });
      } catch (err: any) {
        console.error(`[TIMING] ⏱ T+${Date.now()-t0}ms — ERRO ao enviar WhatsApp: ${err?.message}`);
        logConversation({ action: "conv_reply_error", phone: From, ipAddress, elapsedMs: Date.now()-t0, description: `ERRO ao enviar resposta: ${(err as any)?.message ?? "desconhecido"}` });
      }

      // Aguardar registerExam terminar (deve ser instantâneo)
      await registerPromise;
      console.log(`[TIMING] ⏱ T+${Date.now()-t0}ms — Fluxo completo concluído para ${From}`);
    });

    return;
  }

  // ══════════════════════════════════════════════════════════════════════════
  // CASO B: Mensagem de TEXTO (sem arquivo)
  // ══════════════════════════════════════════════════════════════════════════

  // ── Estado: aguardando nome ────────────────────────────────────────────────
  if (!session || sessionState === "awaiting_name") {
    // Textos muito curtos, URLs, saudações ou vazios não são aceitos como nome
    const isValidName =
      bodyText.length >= 5 &&
      bodyText.length <= 100 &&
      !bodyText.startsWith("http") &&
      /[a-zA-ZÀ-ÿ]/.test(bodyText) &&
      !isSaudacao(bodyText) &&
      bodyText.trim().split(" ").length >= 2; // exige pelo menos nome e sobrenome

    if (!isValidName) {
      await upsertPatientSession(From, { state: "new", sessionState: "awaiting_name" } as any);
      if (!session) {
        // Primeiro contato do paciente
        logConversation({ action: "conv_first_contact", phone: From, ipAddress, description: `Primeiro contato. Texto recebido: "${bodyText.slice(0, 50)}"` });
      } else {
        logConversation({ action: "conv_name_invalid", phone: From, ipAddress, description: `Nome inválido ou saudação: "${bodyText.slice(0, 50)}"` });
      }
      res.send(twiml(
        `Olá! Bem-vindo ao canal seguro do consultório do *${doctorName}*. 👋\n\nPara identificar seu exame corretamente, por favor responda com seu *nome completo*:`
      ));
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
    logConversation({ action: "conv_name_received", phone: From, ipAddress, description: `Nome coletado: "${nome}"` });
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
      logConversation({ action: "conv_cpf_received", phone: From, ipAddress, description: `CPF válido. Cadastro concluído para "${patientName}"` });
      res.send(twiml(
        `✅ Cadastro confirmado, *${patientName}*!\n\nAgora você pode enviar seu exame diretamente nesta conversa.\n\n📋 Formatos aceitos: PDF, JPG, PNG\n📦 Tamanho máximo: ${Math.round(maxFileSize / (1024 * 1024))} MB`
      ));
      logConversation({ action: "conv_registered", phone: From, ipAddress, description: `Paciente "${patientName}" cadastrado com sucesso` });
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
      logConversation({ action: "conv_cpf_invalid", phone: From, ipAddress, description: `Limite de tentativas de CPF atingido (${MAX_CPF_ATTEMPTS}). Sessão reiniciada.` });
      res.send(twiml(
        `❌ Número de tentativas excedido.\n\nPor favor, entre em contato diretamente com o consultório para regularizar seu cadastro.\n\nSe preferir tentar novamente, envie seu *nome completo* para reiniciar.`
      ));
      return;
    }
    await upsertPatientSession(From, { cpfAttempts: novasAttempts } as any);
    logConversation({ action: "conv_cpf_invalid", phone: From, ipAddress, description: `CPF inválido (tentativa ${novasAttempts}/${MAX_CPF_ATTEMPTS})` });
    const restantes = MAX_CPF_ATTEMPTS - novasAttempts;
    res.send(twiml(
      `❌ CPF inválido. Por favor, verifique e envie novamente os *11 números* sem pontos ou traços.\n\n(${restantes} tentativa${restantes > 1 ? "s" : ""} restante${restantes > 1 ? "s" : ""})`
    ));
    return;
  }

  // ── Estado: waiting_more — aguardando SIM ou NÃO ──────────────────────────
  if (sessionState === "waiting_more") {
    if (isSim(bodyText)) {
      logConversation({ action: "conv_sim_received", phone: From, ipAddress, description: `Paciente respondeu SIM — aguardando mais arquivos (${examsInSession} na sessão)` });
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
      logConversation({ action: "conv_nao_received", phone: From, ipAddress, description: `Paciente encerrou sessão com ${examsInSession} exame(s) enviado(s)` });
      res.send(twiml(
        `✅ Perfeito! Seus ${examsInSession} exame${examsInSession > 1 ? "s foram" : " foi"} encaminhado${examsInSession > 1 ? "s" : ""} ao *${doctorName}* com segurança.\n\nVocê receberá uma resposta em breve. 🩺`
      ));
      return;
    }
    // Texto não reconhecido no estado waiting_more
    logConversation({ action: "conv_unknown_text", phone: From, ipAddress, description: `Texto não reconhecido em waiting_more: "${bodyText.slice(0, 50)}"` });
    res.send(twiml(
      `Você tem mais algum arquivo para enviar?\n\nResponda *SIM* para enviar mais ou *NÃO* para encerrar.`
    ));
    return;
  }

  // ── Estado: ready — paciente cadastrado enviando texto ────────────────────
  logConversation({ action: "conv_unknown_text", phone: From, ipAddress, description: `Texto recebido em estado ready: "${bodyText.slice(0, 50)}"` });
  const nome = patientName ? `, ${patientName}` : "";
  res.send(twiml(
    `Olá${nome}! Para enviar seu exame, envie o arquivo PDF ou imagem (JPG/PNG) diretamente nesta conversa.\n\n📦 Tamanho máximo: ${Math.round(maxFileSize / (1024 * 1024))} MB`
  ));
});

// ── Health check ───────────────────────────────────────────────────────────────

router.get("/twilio", (_req: Request, res: Response) => {
  res.json({ status: "ok", service: "Portal Seguro de Exames — Webhook Twilio" });
});

export { router as twilioWebhookRouter };
