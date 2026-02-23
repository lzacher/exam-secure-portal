/**
 * Webhook para receber mensagens do Twilio WhatsApp Business.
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

const router = Router();

/**
 * Valida a assinatura do Twilio para garantir que a requisição é legítima.
 * Em produção com proxy reverso, tenta múltiplas variações de URL.
 */
function validateTwilioSignature(req: Request): boolean {
  const authToken = process.env.TWILIO_AUTH_TOKEN;
  if (!authToken) {
    console.warn("[Webhook] TWILIO_AUTH_TOKEN não configurado — validação desabilitada.");
    return true; // permite em dev sem token
  }

  const twilioSignature = req.headers["x-twilio-signature"] as string;
  if (!twilioSignature) {
    console.warn("[Webhook] Header X-Twilio-Signature ausente.");
    return false;
  }

  // Tenta múltiplas variações de URL para lidar com proxies reversos
  const forwardedProto = (req.headers["x-forwarded-proto"] as string)?.split(",")[0]?.trim();
  const forwardedHost = (req.headers["x-forwarded-host"] as string)?.split(",")[0]?.trim();
  const host = req.headers["host"];
  const path = req.originalUrl;

  const urlVariants = [
    // URL com x-forwarded-proto e x-forwarded-host (proxy reverso padrão)
    forwardedProto && forwardedHost ? `${forwardedProto}://${forwardedHost}${path}` : null,
    // URL com https e x-forwarded-host
    forwardedHost ? `https://${forwardedHost}${path}` : null,
    // URL com x-forwarded-proto e host normal
    forwardedProto && host ? `${forwardedProto}://${host}${path}` : null,
    // URL com https e host normal
    host ? `https://${host}${path}` : null,
    // URL com http e host normal (fallback)
    host ? `http://${host}${path}` : null,
  ].filter(Boolean) as string[];

  // Remove duplicatas
  const uniqueUrls = Array.from(new Set(urlVariants));

  for (const url of uniqueUrls) {
    try {
      const valid = twilio.validateRequest(authToken, twilioSignature, url, req.body);
      if (valid) {
        console.log(`[Webhook] Assinatura válida para URL: ${url}`);
        return true;
      }
    } catch (e) {
      // continua tentando
    }
  }

  console.warn(`[Webhook] Assinatura inválida. Tentadas ${uniqueUrls.length} variações de URL.`);
  console.warn(`[Webhook] Headers: proto=${forwardedProto}, host=${forwardedHost || host}`);
  return false;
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

  // ── Resposta TwiML imediata (Twilio espera resposta rápida) ────────────────
  res.set("Content-Type", "text/xml");

  if (numMedia === 0 || !MediaUrl0) {
    // Mensagem sem arquivo — orientar o paciente
    res.send(`<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Message>Olá! Para enviar seu exame, por favor envie o arquivo PDF ou imagem (JPG/PNG) diretamente nesta conversa. Obrigado!</Message>
</Response>`);
    return;
  }

  // ── Processar exame de forma assíncrona ────────────────────────────────────
  // Responde imediatamente ao Twilio e processa em background
  res.send(`<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Message>Seu exame foi recebido com sucesso! Estamos processando e encaminhando ao médico de forma segura. Você receberá uma confirmação em breve.</Message>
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
      }, ipAddress);

      console.log(`[Webhook] Exame #${examId} processado com sucesso para ${From}`);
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
