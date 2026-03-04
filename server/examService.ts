/**
 * Serviço de processamento de exames médicos.
 *
 * Fluxo:
 * 1. Recebe metadados da mídia do Twilio WhatsApp
 * 2. Faz download do arquivo via URL autenticada do Twilio
 * 3. Valida tipo MIME e tamanho
 * 4. Criptografa com AES-256-GCM
 * 5. Faz upload do arquivo criptografado para S3
 * 6. Envia email ao médico (com ou sem anexo, conforme configuração)
 * 7. Registra logs de auditoria em cada etapa
 */

import axios from "axios";
import { nanoid } from "nanoid";
import { Resend } from "resend";
import { storagePut } from "./storage";
import { encryptBuffer, decryptBuffer } from "./crypto";
import {
  createExam,
  updateExam,
  getDoctorConfig,
  createAuditLog,
} from "./db";

const ACCEPTED_MIME_TYPES = [
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/jpg",
];

const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

export interface TwilioMediaPayload {
  messageSid: string;
  from: string; // número do paciente
  body: string; // texto da mensagem
  mediaUrl: string;
  mediaContentType: string;
  numMedia: number;
  /** Nome do paciente já coletado via conversa (opcional) */
  patientName?: string;
}

/**
 * Processa um exame recebido via WhatsApp.
 * Retorna o ID do exame criado no banco.
 */
export async function processExam(payload: TwilioMediaPayload, ipAddress?: string): Promise<number> {
  const { messageSid, from, body, mediaUrl, mediaContentType, patientName: nameFromSession } = payload;

  // ── 1. Validar tipo de arquivo ──────────────────────────────────────────────
  if (!ACCEPTED_MIME_TYPES.includes(mediaContentType)) {
    throw new Error(
      `Tipo de arquivo não aceito: ${mediaContentType}. Aceitos: PDF, JPG, PNG.`
    );
  }

  // ── 2. Criar registro inicial no banco ─────────────────────────────────────
  const examId = await createExam({
    patientPhone: from,
    patientName: nameFromSession ?? extractPatientName(body),
    twilioMessageSid: messageSid,
    mimeType: mediaContentType,
    originalFilename: generateFilename(mediaContentType),
    messageBody: body || null,
    status: "received",
  });

  await createAuditLog({
    examId,
    action: "exam_received",
    description: `Exame recebido via WhatsApp de ${from}`,
    ipAddress,
    metadata: JSON.stringify({ messageSid, mimeType: mediaContentType }),
  });

  try {
    // ── 3. Download do arquivo via Twilio ─────────────────────────────────────
    const fileBuffer = await downloadTwilioMedia(mediaUrl);

    // ── 4. Validar tamanho ────────────────────────────────────────────────────
    if (fileBuffer.length > MAX_FILE_SIZE_BYTES) {
      throw new Error(
        `Arquivo muito grande: ${fileBuffer.length} bytes. Máximo: ${MAX_FILE_SIZE_BYTES} bytes.`
      );
    }

    await updateExam(examId, { fileSize: fileBuffer.length });

    // ── 5. Criptografar com AES-256-GCM ───────────────────────────────────────
    const { encryptedBuffer, iv, tag } = encryptBuffer(fileBuffer);

    await updateExam(examId, {
      encryptionIv: iv,
      encryptionTag: tag,
      status: "encrypted",
    });

    await createAuditLog({
      examId,
      action: "exam_encrypted",
      description: `Arquivo criptografado com AES-256-GCM. Tamanho: ${fileBuffer.length} bytes`,
      ipAddress,
    });

    // ── 6. Upload para S3 com chave não-enumerável ────────────────────────────
    const s3Key = `exams/${nanoid(32)}-${nanoid(8)}.enc`;
    await storagePut(s3Key, encryptedBuffer, "application/octet-stream");

    await updateExam(examId, { s3Key, status: "encrypted" });

    await createAuditLog({
      examId,
      action: "exam_uploaded_s3",
      description: `Arquivo criptografado armazenado no S3`,
      ipAddress,
      metadata: JSON.stringify({ s3Key }),
    });

    // ── 7. Enviar email ao médico ─────────────────────────────────────────────
    const config = await getDoctorConfig();
    if (!config) {
      throw new Error("Configuração do médico não encontrada. Configure o email de destino.");
    }

    const patientName = nameFromSession ?? extractPatientName(body) ?? from;

    // Decide se envia com anexo ou apenas notificação leve
    const withAttachment = config.emailAttachmentEnabled !== 0;

    await sendExamEmail({
      examId,
      doctorEmail: config.doctorEmail,
      doctorName: config.doctorName,
      fromEmail: config.fromEmail,
      fromName: config.fromName,
      patientPhone: from,
      patientName,
      fileBuffer: withAttachment ? fileBuffer : undefined,
      mimeType: mediaContentType,
      filename: generateFilename(mediaContentType),
      withAttachment,
    });

    await updateExam(examId, {
      status: "sent",
      sentToEmail: config.doctorEmail,
      sentAt: new Date(),
    });

    await createAuditLog({
      examId,
      action: "exam_sent_email",
      description: withAttachment
        ? `Exame enviado por email (com anexo) para ${config.doctorEmail}`
        : `Notificação de novo exame enviada por email para ${config.doctorEmail} (sem anexo — visualização pelo Dashboard)`,
      ipAddress,
      metadata: JSON.stringify({ doctorEmail: config.doctorEmail, withAttachment }),
    });

    // ── 8. Notificação push ao médico ─────────────────────────────────────────
    if (config.pushNotificationsEnabled) {
      try {
        const { notifyOwner } = await import("./_core/notification");
        await notifyOwner({
          title: "Novo exame recebido",
          content: `Exame de ${patientName} recebido via WhatsApp. Acesse o Dashboard para visualizar.`,
        });
      } catch (notifErr) {
        console.warn("[ExamService] Falha ao enviar notificação push:", notifErr);
      }
    }

    return examId;
  } catch (error: any) {
    await updateExam(examId, {
      status: "error",
      errorMessage: error?.message ?? "Erro desconhecido",
    });

    await createAuditLog({
      examId,
      action: "exam_error",
      description: `Erro ao processar exame: ${error?.message}`,
      ipAddress,
    });

    throw error;
  }
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

async function downloadTwilioMedia(mediaUrl: string): Promise<Buffer> {
  const accountSid = process.env.TWILIO_ACCOUNT_SID;
  const authToken = process.env.TWILIO_AUTH_TOKEN;

  if (!accountSid || !authToken) {
    throw new Error("[ExamService] Credenciais Twilio não configuradas.");
  }

  const response = await axios.get(mediaUrl, {
    responseType: "arraybuffer",
    auth: { username: accountSid, password: authToken },
    timeout: 30_000,
  });

  return Buffer.from(response.data);
}

interface SendExamEmailParams {
  examId: number;
  doctorEmail: string;
  doctorName: string;
  fromEmail: string;
  fromName: string;
  patientPhone: string;
  patientName: string;
  fileBuffer?: Buffer;
  mimeType: string;
  filename: string;
  withAttachment: boolean;
}

async function sendExamEmail(params: SendExamEmailParams): Promise<void> {
  const resendApiKey = process.env.RESEND_API_KEY;
  if (!resendApiKey) {
    throw new Error("[ExamService] RESEND_API_KEY não configurada.");
  }

  const resend = new Resend(resendApiKey);

  const receivedAt = new Date().toLocaleString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    dateStyle: "full",
    timeStyle: "short",
  });

  const emailPayload: any = {
    from: `${params.fromName} <${params.fromEmail}>`,
    to: [params.doctorEmail],
    subject: `[Exame] Novo exame de ${params.patientName} — ${new Date().toLocaleDateString("pt-BR")}`,
    html: buildEmailHtml({
      doctorName: params.doctorName,
      patientName: params.patientName,
      patientPhone: params.patientPhone,
      receivedAt,
      examId: params.examId,
      withAttachment: params.withAttachment,
    }),
  };

  if (params.withAttachment && params.fileBuffer) {
    emailPayload.attachments = [
      {
        filename: params.filename,
        content: params.fileBuffer,
      },
    ];
  }

  const { error } = await resend.emails.send(emailPayload);

  if (error) {
    throw new Error(`[ExamService] Falha ao enviar email via Resend: ${error.message}`);
  }
}

function buildEmailHtml(params: {
  doctorName: string;
  patientName: string;
  patientPhone: string;
  receivedAt: string;
  examId: number;
  withAttachment: boolean;
}): string {
  const actionText = params.withAttachment
    ? "Um novo exame foi recebido via WhatsApp e está disponível em anexo."
    : `Um novo exame foi recebido via WhatsApp e está disponível no <strong>Dashboard do Portal</strong> para visualização. <a href="#" style="color:#1e40af;">Acesse o Dashboard</a> para ver o arquivo e responder ao paciente.`;

  return `
<!DOCTYPE html>
<html lang="pt-BR">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"></head>
<body style="font-family: Arial, sans-serif; background: #f5f7fa; margin: 0; padding: 20px;">
  <div style="max-width: 600px; margin: 0 auto; background: #fff; border-radius: 8px; overflow: hidden; box-shadow: 0 2px 8px rgba(0,0,0,0.1);">
    <div style="background: #1e40af; padding: 24px; text-align: center;">
      <h1 style="color: #fff; margin: 0; font-size: 20px;">Portal Seguro de Exames</h1>
      <p style="color: #bfdbfe; margin: 4px 0 0; font-size: 13px;">Transmissão segura conforme LGPD</p>
    </div>
    <div style="padding: 28px;">
      <p style="color: #374151; font-size: 15px;">Dr(a). <strong>${params.doctorName}</strong>,</p>
      <p style="color: #374151; font-size: 15px;">${actionText}</p>
      <table style="width: 100%; border-collapse: collapse; margin: 20px 0; font-size: 14px;">
        <tr style="background: #f0f9ff;">
          <td style="padding: 10px 14px; color: #6b7280; font-weight: 600; width: 40%;">Paciente</td>
          <td style="padding: 10px 14px; color: #111827;">${params.patientName}</td>
        </tr>
        <tr>
          <td style="padding: 10px 14px; color: #6b7280; font-weight: 600;">Telefone</td>
          <td style="padding: 10px 14px; color: #111827;">${params.patientPhone}</td>
        </tr>
        <tr style="background: #f0f9ff;">
          <td style="padding: 10px 14px; color: #6b7280; font-weight: 600;">Recebido em</td>
          <td style="padding: 10px 14px; color: #111827;">${params.receivedAt}</td>
        </tr>
        <tr>
          <td style="padding: 10px 14px; color: #6b7280; font-weight: 600;">ID do Exame</td>
          <td style="padding: 10px 14px; color: #111827;">#${params.examId}</td>
        </tr>
      </table>
      <div style="background: #fef3c7; border-left: 4px solid #f59e0b; padding: 12px 16px; border-radius: 4px; margin-top: 16px;">
        <p style="margin: 0; color: #92400e; font-size: 13px;">
          <strong>Aviso de Segurança (LGPD):</strong> Dados de saúde protegidos pela Lei Geral de Proteção de Dados (Lei 13.709/2018). Trate com sigilo médico.
        </p>
      </div>
    </div>
    <div style="background: #f9fafb; padding: 16px; text-align: center; border-top: 1px solid #e5e7eb;">
      <p style="margin: 0; color: #9ca3af; font-size: 12px;">Portal Seguro de Exames — Transmissão protegida por AES-256-GCM</p>
    </div>
  </div>
</body>
</html>
  `.trim();
}

function extractPatientName(messageBody: string): string | undefined {
  if (!messageBody) return undefined;
  // Tenta extrair nome de padrões comuns: "Nome: João Silva" ou "Paciente: João"
  const match = messageBody.match(/(?:nome|paciente|patient):\s*([^\n,]+)/i);
  return match?.[1]?.trim();
}

function generateFilename(mimeType: string): string {
  const ext =
    mimeType === "application/pdf"
      ? "pdf"
      : mimeType === "image/png"
      ? "png"
      : "jpg";
  const date = new Date().toISOString().split("T")[0];
  return `exame-${date}-${nanoid(6)}.${ext}`;
}

/**
 * Reenvia um exame já armazenado no S3 por email (com anexo).
 */
export async function resendExamEmail(examId: number, performedBy?: string): Promise<void> {
  const { getExamById, createAuditLog, updateExam, getDoctorConfig } = await import("./db");
  const exam = await getExamById(examId);
  if (!exam) throw new Error("Exame não encontrado");
  if (!exam.s3Key || !exam.encryptionIv || !exam.encryptionTag) {
    throw new Error("Arquivo do exame não disponível para reenvio");
  }

  const config = await getDoctorConfig();
  if (!config) throw new Error("Configuração do médico não encontrada");

  // Baixar do S3 e descriptografar
  const { storageGet } = await import("./storage");
  const { url } = await storageGet(exam.s3Key);
  const response = await axios.get(url, { responseType: "arraybuffer", timeout: 30_000 });
  const encryptedBuffer = Buffer.from(response.data);
  const fileBuffer = decryptBuffer(encryptedBuffer, exam.encryptionIv, exam.encryptionTag);

  await sendExamEmail({
    examId,
    doctorEmail: config.doctorEmail,
    doctorName: config.doctorName,
    fromEmail: config.fromEmail,
    fromName: config.fromName,
    patientPhone: exam.patientPhone,
    patientName: exam.patientName ?? exam.patientPhone,
    fileBuffer,
    mimeType: exam.mimeType,
    filename: exam.originalFilename ?? generateFilename(exam.mimeType),
    withAttachment: true, // reenvio sempre com anexo
  });

  await updateExam(examId, {
    status: "sent",
    sentToEmail: config.doctorEmail,
    sentAt: new Date(),
  });

  await createAuditLog({
    examId,
    action: "exam_resent_email",
    description: `Exame reenviado por email (com anexo) para ${config.doctorEmail}`,
    performedBy,
    metadata: JSON.stringify({ doctorEmail: config.doctorEmail }),
  });
}

/**
 * Obtém o arquivo descriptografado do S3 para visualização no Dashboard.
 * Retorna o buffer do arquivo e o tipo MIME.
 */
export async function getExamFileBuffer(examId: number): Promise<{ buffer: Buffer; mimeType: string; filename: string }> {
  const { getExamById } = await import("./db");
  const exam = await getExamById(examId);
  if (!exam) throw new Error("Exame não encontrado");
  if (!exam.s3Key || !exam.encryptionIv || !exam.encryptionTag) {
    throw new Error("Arquivo do exame não disponível");
  }

  const { storageGet } = await import("./storage");
  const { url } = await storageGet(exam.s3Key);
  const response = await axios.get(url, { responseType: "arraybuffer", timeout: 30_000 });
  const encryptedBuffer = Buffer.from(response.data);
  const buffer = decryptBuffer(encryptedBuffer, exam.encryptionIv, exam.encryptionTag);

  return {
    buffer,
    mimeType: exam.mimeType,
    filename: exam.originalFilename ?? generateFilename(exam.mimeType),
  };
}

/**
 * Envia uma resposta ao paciente via WhatsApp usando Twilio.
 */
export async function sendWhatsAppReply(
  toPhone: string,
  message: string,
): Promise<void> {
  const accountSid = process.env.TWILIO_ACCOUNT_SID;
  const authToken = process.env.TWILIO_AUTH_TOKEN;
  const fromWhatsApp = process.env.TWILIO_WHATSAPP_FROM;

  if (!accountSid || !authToken) {
    throw new Error("[ExamService] Credenciais Twilio não configuradas.");
  }

  // Garante formato whatsapp: no número de destino
  const to = toPhone.startsWith("whatsapp:") ? toPhone : `whatsapp:${toPhone}`;
  const from = fromWhatsApp
    ? (fromWhatsApp.startsWith("whatsapp:") ? fromWhatsApp : `whatsapp:${fromWhatsApp}`)
    : "whatsapp:+14155238886"; // número sandbox Twilio padrão

  const url = `https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`;
  const params = new URLSearchParams();
  params.append("To", to);
  params.append("From", from);
  params.append("Body", message);

  const response = await axios.post(url, params, {
    auth: { username: accountSid, password: authToken },
    timeout: 30_000,
  });

  if (response.status >= 400) {
    throw new Error(`[ExamService] Falha ao enviar WhatsApp: ${response.statusText}`);
  }
}
