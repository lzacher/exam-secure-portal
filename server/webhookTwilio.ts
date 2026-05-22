/**
 * Webhook para receber mensagens do Twilio WhatsApp Business — Agente v3 (Exam-secureCPF)
 *
 * Máquina de estados da conversa (sessionState):
 *   "awaiting_cpf"  → primeiro contato, aguardando CPF válido (11 dígitos)
 *   "ready"         → CPF validado via API, paciente identificado, pode enviar exames
 *   "waiting_more"  → arquivo recebido, aguardando SIM/NÃO para mais arquivos
 *
 * Mudanças em relação ao Agente v2:
 *   - REMOVIDO: coleta de nome digitado pelo paciente (estado "awaiting_name")
 *   - ADICIONADO: consulta à API FonteData após validação local do CPF
 *   - ADICIONADO: saudação personalizada com nome oficial da Receita Federal
 *   - ADICIONADO: campos cpfVerified e cpfApiName na sessão
 *   - Fallback gracioso se a API de CPF estiver indisponível
 *
 * Segurança:
 *   - Validação de assinatura HMAC-SHA1 do Twilio (X-Twilio-Signature)
 *   - Validação local mod-11 antes de qualquer chamada externa
 *   - Consulta API FonteData para confirmar situação cadastral
 *   - Apenas tipos de arquivo aceitos (PDF, JPG, PNG)
 *   - Limite de tamanho de arquivo
 *   - Limite de 3 tentativas de CPF inválido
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
} from "./db";
import { consultarCpf, pronome } from "./cpfService";
import { buscarPacienteAmigo } from "./amigoService";

const router = Router();

// ── Constantes ──────────────────────────────────────────────────────────────

const SESSION_TIMEOUT_MS  = 30 * 60 * 1000; // 30 minutos
const MAX_CPF_ATTEMPTS    = 3;
const ACCEPTED_MIME_TYPES = ["application/pdf", "image/jpeg", "image/png"];

// ── Utilitários ─────────────────────────────────────────────────────────────

/**
 * Valida CPF usando o algoritmo oficial dos dígitos verificadores.
 * Mantido aqui para compatibilidade com testes existentes.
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
 * Mensagem pré-preenchida do QR Code — tratada como primeiro contato.
 */
export const QR_CODE_PREFILLED_MESSAGE = "siga as instrucoes para enviar seus exames para o dr. zacher de maneira segura";

/**
 * Verifica se o texto é a mensagem pré-preenchida do QR Code.
 */
export function isQrCodeMessage(text: string): boolean {
  const normalizado = text
    .toLowerCase()
    .trim()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  return normalizado.startsWith(QR_CODE_PREFILLED_MESSAGE.substring(0, 30));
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
    process.env.WEBHOOK_BASE_URL ? `${process.env.WEBHOOK_BASE_URL}/api/webhook/twilio` : null,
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

// ── Handler principal ────────────────────────────────────────────────────────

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

  const maxFileSize = config?.maxFileSizeBytes ?? 10 * 1024 * 1024;
  const doctorName  = config?.doctorName ?? "Dr. Zacher";

  // ── Determinar estado da sessão ────────────────────────────────────────────
  // Compatibilidade com sessões legadas do agente v2 (que tinham estado "named"):
  // - state='named' com CPF → ready
  // - state='named' sem CPF → awaiting_cpf
  // - estado "awaiting_name" do v2 → remapear para awaiting_cpf
  const rawSessionState = (session as any)?.sessionState;
  const hasCpf = !!(session as any)?.cpf;
  const isLegacySession = session && (!rawSessionState || rawSessionState === "awaiting_name") && session.state === "named";

  let sessionState: string;
  if (!session) {
    sessionState = "awaiting_cpf";
  } else if (isLegacySession) {
    sessionState = hasCpf ? "ready" : "awaiting_cpf";
    setImmediate(async () => {
      await upsertPatientSession(From, { sessionState: hasCpf ? "ready" : "awaiting_cpf" });
    });
  } else if (rawSessionState === "awaiting_name") {
    // Sessão do agente v2 ainda em awaiting_name → redirecionar para awaiting_cpf
    sessionState = "awaiting_cpf";
    setImmediate(async () => {
      await upsertPatientSession(From, { sessionState: "awaiting_cpf" });
    });
  } else {
    sessionState = rawSessionState ?? "awaiting_cpf";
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

    // Paciente sem CPF validado não pode enviar arquivo ainda
    if (!session || sessionState === "awaiting_cpf") {
      await upsertPatientSession(From, { state: "new", sessionState: "awaiting_cpf" } as any);
      res.send(twiml(
        `Olá! Bem-vindo ao canal seguro do consultório do *${doctorName}*. 👋\n\nAntes de enviar seu exame, preciso confirmar sua identidade.\n\nPor favor, envie seus *11 números do CPF* (sem pontos ou traços):\n\nExemplo: 52998224725`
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

    // ── Arquivo válido: resposta imediata ──────────────────────────────────
    const novoContador = examsInSession + 1;
    const greeting     = patientName ? `, ${patientName}` : "";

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
          .then((examId) => console.log(`[Webhook v3] Exame #${examId} registrado para ${From} (${patientName ?? "sem nome"})`))
          .catch((error: any) => console.error(`[Webhook v3] Erro ao registrar exame de ${From}:`, error?.message)),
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

  // ── Estado: aguardando CPF ─────────────────────────────────────────────────
  if (!session || sessionState === "awaiting_cpf") {
    const cpfDigitos = bodyText.replace(/\D/g, "");

    // Mensagem do QR Code ou texto sem dígitos suficientes → pedir CPF
    const pareceSerCpf = cpfDigitos.length >= 11;
    if (!pareceSerCpf || isQrCodeMessage(bodyText)) {
      await upsertPatientSession(From, { state: "new", sessionState: "awaiting_cpf" } as any);
      res.send(twiml(
        `Olá! Bem-vindo ao canal seguro do consultório do *${doctorName}*. 👋\n\nPara confirmar sua identidade e encaminhar seus exames corretamente, envie seus *11 números do CPF* (sem pontos ou traços):\n\nExemplo: 52998224725`
      ));
      return;
    }

    // ── Validação local (mod-11) — sem custo, síncrona ────────────────────
    if (!validarCPF(cpfDigitos)) {
      const novasAttempts = cpfAttempts + 1;

      if (novasAttempts >= MAX_CPF_ATTEMPTS) {
        await upsertPatientSession(From, {
          sessionState: "awaiting_cpf",
          cpf: null,
          cpfAttempts: 0,
          state: "new",
        } as any);
        res.send(twiml(
          `❌ Número de tentativas excedido.\n\nPor favor, entre em contato diretamente com o consultório para regularizar seu cadastro.\n\nSe preferir tentar novamente, envie seu *CPF* para reiniciar.`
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

    // ── Consulta à API de CPF (FonteData) ─────────────────────────────────
    // CPF passou na validação local — agora consultamos a Receita Federal
    const resultado = await consultarCpf(cpfDigitos);

    if (!resultado.ok) {
      // ── CPF com situação irregular ──────────────────────────────────────
      if (resultado.motivo === "irregular") {
        await upsertPatientSession(From, {
          sessionState: "awaiting_cpf",
          cpfAttempts: 0,
          state: "new",
        } as any);
        res.send(twiml(
          `⚠️ Seu CPF consta com situação irregular na Receita Federal.\n\nPor favor, entre em contato com o consultório para orientações:\n📞 Entre em contato diretamente com o ${doctorName}.`
        ));
        return;
      }

      // ── CPF não encontrado na base ──────────────────────────────────────
      if (resultado.motivo === "nao_encontrado") {
        const novasAttempts = cpfAttempts + 1;
        await upsertPatientSession(From, { cpfAttempts: novasAttempts } as any);
        const restantes = MAX_CPF_ATTEMPTS - novasAttempts;
        if (novasAttempts >= MAX_CPF_ATTEMPTS) {
          await upsertPatientSession(From, { cpfAttempts: 0, state: "new" } as any);
          res.send(twiml(
            `❌ CPF não localizado. Por favor, entre em contato diretamente com o consultório.`
          ));
        } else {
          res.send(twiml(
            `❌ CPF não localizado. Verifique e envie novamente.\n\n(${restantes} tentativa${restantes > 1 ? "s" : ""} restante${restantes > 1 ? "s" : ""})`
          ));
        }
        return;
      }

      // ── API indisponível — fallback gracioso ────────────────────────────
      // Aceitamos o CPF localmente e seguimos sem saudação personalizada
      console.warn(`[Webhook v3] API de CPF indisponível para ${From} — prosseguindo sem nome.`);
      await upsertPatientSession(From, {
        cpf: cpfDigitos,
        sessionState: "ready",
        cpfAttempts: 0,
        state: "named",
        cpfVerified: 0,   // 0 = verificado apenas localmente
      } as any);
      await updateExamsPatientName(From, "");
      res.send(twiml(
        `✅ CPF confirmado!\n\nAgora você pode enviar seu exame diretamente nesta conversa.\n\n📋 Formatos aceitos: PDF, JPG, PNG\n📦 Tamanho máximo: ${Math.round(maxFileSize / (1024 * 1024))} MB`
      ));
      return;
    }

    // ── CPF válido e confirmado pela API de CPF ────────────────────────────
    // Usa nome social se disponível (respeito LGPD / inclusão)
    const nomeExibicao = resultado.nomeSocial ?? resultado.nome;
    const tratamento   = pronome(resultado.sexo);

    // ── Consulta ao prontuário AMIGOapp ────────────────────────────────────
    // Busca por CPF primeiro, depois por nome como fallback
    const amigo = await buscarPacienteAmigo(cpfDigitos, From);

    // ── Paciente NÃO encontrado no prontuário ──────────────────────────────
    if (!amigo.encontrado) {

      if (amigo.motivo === "api_indisponivel") {
        // AMIGOapp fora do ar — não bloqueia, mas avisa o médico nos logs
        console.warn(`[Webhook v3] AMIGOapp indisponível para ${From} — prosseguindo sem verificação de prontuário.`);
        // Continua o fluxo normalmente (ver bloco abaixo)

      } else {
        // Paciente genuinamente não cadastrado
        console.log(`[Webhook v3] Paciente não encontrado no AMIGOapp: CPF=${cpfDigitos}, Nome="${nomeExibicao}"`);

        // Salva sessão como não cadastrado para rastreabilidade
        await upsertPatientSession(From, {
          cpf: cpfDigitos,
          patientName: nomeExibicao,
          sessionState: "awaiting_cpf", // volta ao início — não libera envio de exames
          cpfAttempts: 0,
          state: "new",
          cpfVerified: 1,
        } as any);

        res.send(twiml(
          `Olá, ${tratamento} *${nomeExibicao}*! 👋\n\n` +
          `Identificamos seu CPF, porém *não encontramos seu cadastro* em nossa base de pacientes.\n\n` +
          `Para atendimento, entre em contato pelo telefone:\n` +
          `📞 *(51) 99977-4416*\n\n` +
          `Será um prazer atendê-lo(a) presencialmente! 🩺`
        ));
        return;
      }
    }

    // ── Paciente encontrado (ou AMIGOapp indisponível — fallback) ──────────
    const amigoId   = amigo.encontrado ? amigo.paciente.id   : null;
    const amigoNome = amigo.encontrado ? amigo.paciente.name : null;
    const viaBusca  = amigo.encontrado ? amigo.via           : "indisponivel";

    if (amigo.encontrado) {
      console.log(`[Webhook v3] Paciente confirmado no AMIGOapp via ${viaBusca}: ${amigoNome} (id=${amigoId})`);
    }

    // Salvar sessão com todos os dados confirmados
    await upsertPatientSession(From, {
      cpf: cpfDigitos,
      patientName: nomeExibicao,
      sessionState: "ready",
      cpfAttempts: 0,
      state: "named",
      cpfVerified: 1,
      cpfApiName: resultado.nome,
      // Campos extras para rastreabilidade (ignorados pelo Drizzle se não existirem no schema)
      amigoPatientId: amigoId,
    } as any);
    await updateExamsPatientName(From, nomeExibicao);

    console.log(`[Webhook v3] Sessão pronta — ${nomeExibicao} (CPF=${cpfDigitos}, AMIGOid=${amigoId ?? "n/a"})`);

    res.send(twiml(
      `✅ Identidade confirmada!\n\n` +
      `Olá, ${tratamento} *${nomeExibicao}*! 😊\n\n` +
      `Agora você pode enviar seu exame diretamente nesta conversa.\n\n` +
      `📋 Formatos aceitos: PDF, JPG, PNG\n` +
      `📦 Tamanho máximo: ${Math.round(maxFileSize / (1024 * 1024))} MB`
    ));
    return;
  }

  // ── Estado: waiting_more — aguardando SIM ou NÃO ──────────────────────────
  if (sessionState === "waiting_more") {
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

    // Texto não reconhecido no estado waiting_more
    res.send(twiml(
      `Você tem mais algum arquivo para enviar?\n\nResponda *SIM* para enviar mais ou *NÃO* para encerrar.`
    ));
    return;
  }

  // ── Estado: ready — paciente identificado enviando texto ──────────────────
  const nome = patientName ? `, ${patientName}` : "";
  res.send(twiml(
    `Olá${nome}! Para enviar seu exame, envie o arquivo PDF ou imagem (JPG/PNG) diretamente nesta conversa.\n\n📦 Tamanho máximo: ${Math.round(maxFileSize / (1024 * 1024))} MB`
  ));
});

// ── Health check ─────────────────────────────────────────────────────────────

router.get("/twilio", (_req: Request, res: Response) => {
  res.json({ status: "ok", service: "Portal Seguro de Exames — Webhook Twilio v3 (Exam-secureCPF)" });
});

export { router as twilioWebhookRouter };
