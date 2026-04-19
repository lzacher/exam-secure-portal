/**
 * Serviço de processamento de exames médicos.
 *
 * Fluxo:
 * 1. Recebe metadados da mídia do Twilio WhatsApp
 * 2. Faz download do arquivo via URL autenticada do Twilio
 * 3. Valida tipo MIME e tamanho
 * 4. Criptografa com AES-256-GCM
 * 5. Faz upload do arquivo criptografado para S3
 * 6. Envia email ao médico (se emailNotificationEnabled = 1)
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
  countExamsByPhone,
} from "./db";

const ACCEPTED_MIME_TYPES = [
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/jpg",
];

const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

// URL base do portal (usada nos links dos e-mails)
const PORTAL_URL = process.env.PORTAL_URL ?? "https://examportal-ze9lozzd.manus.space";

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
  const tp = Date.now();
  console.log(`[TIMING:processExam] ⏱ T+0ms — Iniciado para ${from} (${mediaContentType})`);

  // ── 1. Validar tipo de arquivo ──────────────────────────────────────────────
  if (!ACCEPTED_MIME_TYPES.includes(mediaContentType)) {
    throw new Error(
      `Tipo de arquivo não aceito: ${mediaContentType}. Aceitos: PDF, JPG, PNG.`
    );
  }

  // ── 2. Criar registro inicial no banco ─────────────────────────
  const examId = await createExam({
    patientPhone: from,
    patientName: nameFromSession ?? extractPatientName(body),
    twilioMessageSid: messageSid,
    mimeType: mediaContentType,
    originalFilename: generateFilename(mediaContentType),
    messageBody: body || null,
    status: "received",
  });
  console.log(`[TIMING:processExam] ⏱ T+${Date.now()-tp}ms — Exame #${examId} criado no banco`);

  await createAuditLog({
    examId,
    action: "exam_received",
    description: `Exame recebido via WhatsApp de ${from}`,
    ipAddress,
    metadata: JSON.stringify({ messageSid, mimeType: mediaContentType }),
  });

  try {
    // ── 3. Download do arquivo via Twilio ─────────────────────────────
    console.log(`[TIMING:processExam] ⏱ T+${Date.now()-tp}ms — Download do arquivo iniciado...`);
    const fileBuffer = await downloadTwilioMedia(mediaUrl);
    console.log(`[TIMING:processExam] ⏱ T+${Date.now()-tp}ms — Download concluído: ${fileBuffer.length} bytes (${(fileBuffer.length/1024).toFixed(1)} KB)`);

    // ── 4. Validar tamanho ────────────────────────────────────────────
    if (fileBuffer.length > MAX_FILE_SIZE_BYTES) {
      throw new Error(
        `Arquivo muito grande: ${fileBuffer.length} bytes. Máximo: ${MAX_FILE_SIZE_BYTES} bytes.`
      );
    }

    await updateExam(examId, { fileSize: fileBuffer.length });

    // ── 5. Criptografar com AES-256-GCM ─────────────────────────────────
    console.log(`[TIMING:processExam] ⏱ T+${Date.now()-tp}ms — Criptografia AES-256-GCM iniciada...`);
    const { encryptedBuffer, iv, tag } = encryptBuffer(fileBuffer);
    console.log(`[TIMING:processExam] ⏱ T+${Date.now()-tp}ms — Criptografia concluída`);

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

    // ── 6. Upload para S3 com chave não-enumerável ────────────────────────
    console.log(`[TIMING:processExam] ⏱ T+${Date.now()-tp}ms — Upload S3 iniciado...`);
    const s3Key = `exams/${nanoid(32)}-${nanoid(8)}.enc`;
    await storagePut(s3Key, encryptedBuffer, "application/octet-stream");
    console.log(`[TIMING:processExam] ⏱ T+${Date.now()-tp}ms — Upload S3 concluído`);

    await updateExam(examId, { s3Key, status: "encrypted" });

    await createAuditLog({
      examId,
      action: "exam_uploaded_s3",
      description: `Arquivo criptografado armazenado no S3`,
      ipAddress,
      metadata: JSON.stringify({ s3Key }),
    });

    // ── 7. Enviar email ao médico ─────────────────────────────────────────
    console.log(`[TIMING:processExam] ⏱ T+${Date.now()-tp}ms — Buscando config do médico...`);
    const config = await getDoctorConfig();
    if (!config) {
      throw new Error("Configuração do médico não encontrada. Configure o email de destino.");
    }

    const patientName = nameFromSession ?? extractPatientName(body) ?? from;
    const emailEnabled = config.emailNotificationEnabled !== 0;

    if (emailEnabled) {
      const previousExams = await countExamsByPhone(from);
      const previousCount = Math.max(0, previousExams - 1);

      // Opção B: anexo desativado para eliminar gargalo de 15-25s no envio do e-mail.
      // O médico acessa o arquivo diretamente pelo Dashboard.
      const withAttachment = false;
      console.log(`[TIMING:processExam] ⏱ T+${Date.now()-tp}ms — Enviando e-mail ao médico (comAnexo=false — Opção B)...`);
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
        previousExamsCount: previousCount,
      });

      console.log(`[TIMING:processExam] ⏱ T+${Date.now()-tp}ms — E-mail enviado`);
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
    } else {
      // E-mail desativado — apenas atualiza status
      await updateExam(examId, { status: "sent" });
      await createAuditLog({
        examId,
        action: "exam_sent_email",
        description: `Notificação por e-mail desativada nas configurações. Exame disponível no Dashboard.`,
        ipAddress,
      });
    }

    // ── 8. Notificação push ao médico ─────────────────────────────────────────
    if (config.pushNotificationsEnabled) {
      console.log(`[TIMING:processExam] ⏱ T+${Date.now()-tp}ms — Enviando notificação push...`);
      try {
        const { notifyOwner } = await import("./_core/notification");
        await notifyOwner({
          title: "Novo exame recebido",
          content: `Exame de ${patientName} recebido via WhatsApp. Acesse o Dashboard para visualizar.`,
        });
        console.log(`[TIMING:processExam] ⏱ T+${Date.now()-tp}ms — Notificação push enviada`);
      } catch (notifErr) {
        console.warn(`[TIMING:processExam] ⏱ T+${Date.now()-tp}ms — Falha na notificação push:`, notifErr);
      }
    }

    console.log(`[TIMING:processExam] ⏱ T+${Date.now()-tp}ms — ✅ processExam concluído para exame #${examId}`);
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
  previousExamsCount?: number;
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
    html: buildExamNotificationHtml({
      doctorName: params.doctorName,
      patientName: params.patientName,
      patientPhone: params.patientPhone,
      receivedAt,
      examId: params.examId,
      withAttachment: params.withAttachment,
      previousExamsCount: params.previousExamsCount ?? 0,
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

/**
 * Envia e-mail de confirmação ao médico após responder ao paciente.
 */
export async function sendReplyConfirmationEmail(params: {
  examId: number;
  doctorEmail: string;
  doctorName: string;
  fromEmail: string;
  fromName: string;
  patientName: string;
  patientPhone: string;
  replyText: string;
}): Promise<void> {
  const resendApiKey = process.env.RESEND_API_KEY;
  if (!resendApiKey) return; // silencioso se não configurado

  const resend = new Resend(resendApiKey);

  const repliedAt = new Date().toLocaleString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    dateStyle: "full",
    timeStyle: "short",
  });

  const examUrl = `${PORTAL_URL}/dashboard`;

  const html = `
<!DOCTYPE html>
<html lang="pt-BR">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"></head>
<body style="font-family: Arial, sans-serif; background: #f5f7fa; margin: 0; padding: 20px;">
  <div style="max-width: 600px; margin: 0 auto; background: #fff; border-radius: 8px; overflow: hidden; box-shadow: 0 2px 8px rgba(0,0,0,0.1);">
    <div style="background: #065f46; padding: 24px; text-align: center;">
      <h1 style="color: #fff; margin: 0; font-size: 20px;">✓ Resposta Enviada ao Paciente</h1>
      <p style="color: #a7f3d0; margin: 4px 0 0; font-size: 13px;">Portal Seguro de Exames</p>
    </div>
    <div style="padding: 28px;">
      <p style="color: #374151; font-size: 15px;">Dr(a). <strong>${params.doctorName}</strong>,</p>
      <p style="color: #374151; font-size: 15px;">Sua resposta ao paciente foi enviada com sucesso via WhatsApp.</p>
      <table style="width: 100%; border-collapse: collapse; margin: 20px 0; font-size: 14px;">
        <tr style="background: #f0fdf4;">
          <td style="padding: 10px 14px; color: #6b7280; font-weight: 600; width: 40%;">Paciente</td>
          <td style="padding: 10px 14px; color: #111827;">${params.patientName}</td>
        </tr>
        <tr>
          <td style="padding: 10px 14px; color: #6b7280; font-weight: 600;">Telefone</td>
          <td style="padding: 10px 14px; color: #111827;">${params.patientPhone}</td>
        </tr>
        <tr style="background: #f0fdf4;">
          <td style="padding: 10px 14px; color: #6b7280; font-weight: 600;">Respondido em</td>
          <td style="padding: 10px 14px; color: #111827;">${repliedAt}</td>
        </tr>
        <tr>
          <td style="padding: 10px 14px; color: #6b7280; font-weight: 600;">ID do Exame</td>
          <td style="padding: 10px 14px; color: #111827;">#${params.examId}</td>
        </tr>
      </table>
      <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 16px; margin: 16px 0;">
        <p style="margin: 0 0 8px; color: #6b7280; font-size: 12px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.05em;">Texto da resposta enviada</p>
        <p style="margin: 0; color: #1e293b; font-size: 14px; line-height: 1.6;">${params.replyText.replace(/\n/g, "<br>")}</p>
      </div>
      <div style="text-align: center; margin-top: 24px;">
        <a href="${examUrl}" style="display: inline-block; background: #1e40af; color: #fff; padding: 12px 28px; border-radius: 6px; text-decoration: none; font-size: 14px; font-weight: 600;">Abrir Dashboard</a>
      </div>
    </div>
    <div style="background: #f9fafb; padding: 16px; text-align: center; border-top: 1px solid #e5e7eb;">
      <p style="margin: 0; color: #9ca3af; font-size: 12px;">Portal Seguro de Exames — Transmissão protegida por AES-256-GCM</p>
    </div>
  </div>
</body>
</html>`.trim();

  const { error } = await resend.emails.send({
    from: `${params.fromName} <${params.fromEmail}>`,
    to: [params.doctorEmail],
    subject: `[Confirmação] Resposta enviada a ${params.patientName} — Exame #${params.examId}`,
    html,
  });

  if (error) {
    console.warn(`[ExamService] Falha ao enviar e-mail de confirmação: ${error.message}`);
  }
}

function buildExamNotificationHtml(params: {
  doctorName: string;
  patientName: string;
  patientPhone: string;
  receivedAt: string;
  examId: number;
  withAttachment: boolean;
  previousExamsCount: number;
}): string {
  const examUrl = `${PORTAL_URL}/dashboard`;

  const actionText = params.withAttachment
    ? "Um novo exame foi recebido via WhatsApp e está disponível em anexo neste e-mail."
    : `Um novo exame foi recebido via WhatsApp. Clique no botão abaixo para visualizá-lo no Dashboard.`;

  const historyNote = params.previousExamsCount > 0
    ? `<p style="color: #6b7280; font-size: 13px; margin: 0 0 16px;">Este paciente já enviou <strong>${params.previousExamsCount}</strong> exame(s) anteriormente.</p>`
    : "";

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
      ${historyNote}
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
      <div style="text-align: center; margin: 24px 0;">
        <a href="${examUrl}" style="display: inline-block; background: #1e40af; color: #fff; padding: 12px 28px; border-radius: 6px; text-decoration: none; font-size: 14px; font-weight: 600;">Abrir Dashboard</a>
      </div>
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
</html>`.trim();
}

function extractPatientName(messageBody: string): string | undefined {
  if (!messageBody) return undefined;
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
    withAttachment: true,
    previousExamsCount: 0,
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
