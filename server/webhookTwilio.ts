/**
 * Webhook para receber mensagens do Twilio WhatsApp Business.
 *
 * Fluxo de coleta do nome do paciente:
 * 1. Primeira mensagem (sem arquivo): pergunta o nome.
 * 2. Segunda mensagem (sem arquivo, estado "new"): salva o nome e confirma.
 * 3. Mensagem com arquivo: processa o exame, associando o nome já coletado.
 *
 * Segurança:
 * - Validação de assinatura HMAC-SHA1 do Twilio (X-Twilio-Signature)
 * - Apenas tipos de arquivo aceitos (PDF, JPG, PNG)
 * - Limite de tamanho de arquivo
 * - Logs de auditoria em cada etapa
 */

import { Request, Response, Router } from "express";
import twilio from "twilio";
import { processExam } from "./examService";
import {
  getPatientSession,
  updateExamsPatientName,
  upsertPatientSession,
} from "./db";

const router = Router();

/**
 * Valida a assinatura do Twilio para garantir que a requisição é legítima.
 * Tenta múltiplas variações de URL para compatibilidade com proxy reverso em produção.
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
  const forwardedHost = (req.headers["x-forwarded-host"] as string)?.split(",")[0]?.trim();
  const host = req.headers["host"];
  const path = req.originalUrl;

  // Tenta múltiplas variações de URL para lidar com proxies reversos
  const urlVariants = [
    // URL fixa do portal publicado (confirmada em produção)
    "https://examportal-ze9lozzd.manus.space/api/webhook/twilio",
    // URL com x-forwarded-proto e x-forwarded-host
    forwardedProto && forwardedHost ? `${forwardedProto}://${forwardedHost}${path}` : null,
    // URL com https e x-forwarded-host
    forwardedHost ? `https://${forwardedHost}${path}` : null,
    // URL com x-forwarded-proto e host normal
    forwardedProto && host ? `${forwardedProto}://${host}${path}` : null,
    // URL com https e host normal
    host ? `https://${host}${path}` : null,
  ].filter(Boolean) as string[];

  const uniqueUrls = Array.from(new Set(urlVariants));

  for (const url of uniqueUrls) {
    try {
      const valid = twilio.validateRequest(authToken, twilioSignature, url, req.body);
      if (valid) {
        console.log(`[Webhook] Assinatura válida para URL: ${url}`);
        return true;
      }
    } catch (e) {
      // continua tentando próxima variação
    }
  }

  console.warn(`[Webhook] Assinatura Twilio inválida em todas as ${uniqueUrls.length} variações de URL — requisição rejeitada.`);
  return false;
}

/**
 * Normaliza o nome recebido: capitaliza cada palavra, remove espaços extras.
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
 * POST /api/webhook/twilio
 * Recebe mensagens do WhatsApp Business via Twilio.
 */
router.post("/twilio", async (req: Request, res: Response) => {
  // ── Validar assinatura Twilio ──────────────────────────────────────────────
  if (!validateTwilioSignature(req)) {
    console.warn("[Webhook] Assinatura Twilio inválida — requisição rejeitada.");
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
  } = req.body;

  const numMedia = parseInt(NumMedia ?? "0", 10);
  const ipAddress = (req.headers["x-forwarded-for"] as string)?.split(",")[0]?.trim() ?? req.ip;
  const bodyText = (Body ?? "").trim();

  res.set("Content-Type", "text/xml");

  // ── Buscar sessão do paciente ──────────────────────────────────────────────
  const session = await getPatientSession(From);

  // ── Caso 1: Mensagem SEM arquivo ──────────────────────────────────────────
  if (numMedia === 0 || !MediaUrl0) {
    if (!session || session.state === "new") {
      // Ainda não temos o nome. Se o paciente enviou texto, pode ser o nome.
      if (bodyText.length >= 2 && bodyText.length <= 100 && !bodyText.startsWith("http")) {
        // Interpretar como nome
        const patientName = normalizeName(bodyText);
        await upsertPatientSession(From, { patientName, state: "named" });
        // Atualizar exames anteriores deste número que ainda não têm nome
        await updateExamsPatientName(From, patientName);
        console.log(`[Webhook] Nome coletado para ${From}: ${patientName}`);
        res.send(`<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Message>Olá, ${patientName}! 😊 Seu nome foi registrado. Agora envie o arquivo do exame (PDF, JPG ou PNG) diretamente nesta conversa e encaminharemos ao Dr. Zacher com segurança.</Message>
</Response>`);
      } else {
        // Primeira mensagem ou texto inválido — pedir o nome
        await upsertPatientSession(From, { state: "new" });
        res.send(`<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Message>Olá! Bem-vindo ao Portal de Exames do Dr. Zacher Urologista. 👋

Para identificar seu exame, por favor responda com seu *nome completo*.</Message>
</Response>`);
      }
    } else {
      // Paciente já tem nome — lembrar de enviar o arquivo
      const name = session.patientName ? `, ${session.patientName}` : "";
      res.send(`<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Message>Olá${name}! Para enviar seu exame, por favor envie o arquivo PDF ou imagem (JPG/PNG) diretamente nesta conversa. Obrigado!</Message>
</Response>`);
    }
    return;
  }

  // ── Caso 2: Mensagem COM arquivo — processar exame ────────────────────────
  // Garantir que temos sessão criada (mesmo que sem nome ainda)
  if (!session) {
    await upsertPatientSession(From, { state: "new" });
  }

  const patientName = session?.patientName ?? undefined;

  // Responde imediatamente ao Twilio e processa em background
  const greeting = patientName ? `, ${patientName}` : "";
  res.send(`<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Message>Seu exame foi recebido com sucesso${greeting}! ✅ Estamos processando e encaminhando ao médico de forma segura. Você receberá uma confirmação em breve.</Message>
</Response>`);

  // Processa em background (não bloqueia a resposta)
  setImmediate(async () => {
    try {
      const examId = await processExam({
        messageSid: MessageSid,
        from: From,
        body: Body ?? "",
        mediaUrl: MediaUrl0,
        mediaContentType: MediaContentType0,
        numMedia,
        patientName,
      }, ipAddress);

      console.log(`[Webhook] Exame #${examId} processado com sucesso para ${From} (${patientName ?? "sem nome"})`);
    } catch (error: any) {
      console.error(`[Webhook] Erro ao processar exame de ${From}:`, error?.message);
    }
  });
});

/**
 * GET /api/webhook/twilio
 * Health check do webhook (útil para verificação no painel Twilio).
 */
router.get("/twilio", (_req: Request, res: Response) => {
  res.json({ status: "ok", service: "Portal Seguro de Exames — Webhook Twilio" });
});

export { router as twilioWebhookRouter };
