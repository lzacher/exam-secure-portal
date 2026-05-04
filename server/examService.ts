/**
 * Serviço de processamento de exames médicos — Opção C (download sob demanda).
 *
 * Fluxo no webhook (rápido, ~800ms):
 * 1. Valida tipo MIME
 * 2. Cria registro no banco com status "received" e salva a URL do Twilio
 * 3. Retorna imediatamente — SEM download do arquivo
 *
 * Fluxo sob demanda (quando médico clica em visualizar/baixar):
 * 1. Faz download do arquivo via URL autenticada do Twilio
 * 2. Valida tamanho
 * 3. Criptografa com AES-256-GCM
 * 4. Faz upload do arquivo criptografado para S3
 * 5. Atualiza s3Key, encryptionIv, encryptionTag e status no banco
 */

import axios from "axios";
import { nanoid } from "nanoid";
import { storagePut } from "./storage";
import { encryptBuffer, decryptBuffer } from "./crypto";
import {
  createExam,
  updateExam,
  createAuditLog,
  getExamById,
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
 * Registra um exame recebido via WhatsApp SEM fazer download do arquivo.
 * Salva apenas os metadados e a URL do Twilio para download posterior.
 * Status inicial: "received".
 * Retorna o ID do exame criado.
 */
export async function registerExam(
  payload: TwilioMediaPayload,
  ipAddress?: string
): Promise<number> {
  const {
    messageSid,
    from,
    body,
    mediaUrl,
    mediaContentType,
    patientName: nameFromSession,
  } = payload;

  // ── 1. Validar tipo de arquivo ──────────────────────────────────────────────
  if (!ACCEPTED_MIME_TYPES.includes(mediaContentType)) {
    throw new Error(
      `Tipo de arquivo não aceito: ${mediaContentType}. Aceitos: PDF, JPG, PNG.`
    );
  }

  // ── 2. Criar registro no banco com URL do Twilio ───────────────────────────
  const examId = await createExam({
    patientPhone: from,
    patientName: nameFromSession ?? extractPatientName(body),
    twilioMessageSid: messageSid,
    mimeType: mediaContentType,
    originalFilename: generateFilename(mediaContentType),
    messageBody: body || null,
    twilioMediaUrl: mediaUrl,
    status: "received",
  });

  await createAuditLog({
    examId,
    action: "exam_received",
    description: `Exame recebido via WhatsApp de ${from}. Arquivo aguardando download sob demanda.`,
    ipAddress,
    metadata: JSON.stringify({ messageSid, mimeType: mediaContentType }),
  });

  return examId;
}

/**
 * Faz o download, criptografia e upload S3 de um exame sob demanda.
 * Chamado quando o médico clica em visualizar/baixar no Dashboard.
 * Atualiza s3Key, encryptionIv, encryptionTag e status no banco.
 */
export async function processExamOnDemand(
  examId: number,
  ipAddress?: string
): Promise<void> {
  const exam = await getExamById(examId);
  if (!exam) throw new Error("Exame não encontrado");

  // Se já foi processado, não faz nada
  if (exam.s3Key && exam.encryptionIv && exam.encryptionTag) {
    return;
  }

  if (!exam.twilioMediaUrl) {
    throw new Error(
      "URL do arquivo Twilio não disponível. O exame pode ter sido recebido antes da atualização do sistema."
    );
  }

  // Marcar como em processamento
  await updateExam(examId, { status: "pending_download" });

  try {
    // ── 1. Download do arquivo via Twilio ─────────────────────────────────────
    const fileBuffer = await downloadTwilioMedia(exam.twilioMediaUrl);

    // ── 2. Validar tamanho ────────────────────────────────────────────────────
    if (fileBuffer.length > MAX_FILE_SIZE_BYTES) {
      throw new Error(
        `Arquivo muito grande: ${fileBuffer.length} bytes. Máximo: ${MAX_FILE_SIZE_BYTES} bytes.`
      );
    }

    await updateExam(examId, { fileSize: fileBuffer.length });

    // ── 3. Criptografar com AES-256-GCM ───────────────────────────────────────
    const { encryptedBuffer, iv, tag } = encryptBuffer(fileBuffer);

    await createAuditLog({
      examId,
      action: "exam_encrypted",
      description: `Arquivo criptografado com AES-256-GCM sob demanda. Tamanho: ${fileBuffer.length} bytes`,
      ipAddress,
    });

    // ── 4. Upload para S3 com chave não-enumerável ────────────────────────────
    const s3Key = `exams/${nanoid(32)}-${nanoid(8)}.enc`;
    await storagePut(s3Key, encryptedBuffer, "application/octet-stream");

    // ── 5. Atualizar banco com s3Key e status ─────────────────────────────────
    await updateExam(examId, {
      s3Key,
      encryptionIv: iv,
      encryptionTag: tag,
      status: "sent",
      clinicalStatus: "downloaded",
    });

    await createAuditLog({
      examId,
      action: "exam_uploaded_s3",
      description: `Arquivo criptografado armazenado no S3 (download sob demanda)`,
      ipAddress,
      metadata: JSON.stringify({ s3Key }),
    });
  } catch (error: any) {
    await updateExam(examId, {
      status: "error",
      errorMessage: error?.message ?? "Erro desconhecido ao processar arquivo",
    });

    await createAuditLog({
      examId,
      action: "exam_error",
      description: `Erro ao processar exame sob demanda: ${error?.message}`,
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
    timeout: 60_000,
  });

  return Buffer.from(response.data);
}

export function generateFilename(mimeType: string): string {
  const ext: Record<string, string> = {
    "application/pdf": "pdf",
    "image/jpeg": "jpg",
    "image/jpg": "jpg",
    "image/png": "png",
  };
  const extension = ext[mimeType] ?? "bin";
  const timestamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  return `exame-${timestamp}.${extension}`;
}

export function extractPatientName(body: string): string | undefined {
  if (!body) return undefined;
  const match = body.match(/(?:meu nome[:\s]+|sou[:\s]+|nome[:\s]+)([A-Za-zÀ-ÿ\s]{2,50})/i);
  return match?.[1]?.trim() || undefined;
}

/**
 * Obtém o arquivo descriptografado do S3 para visualização no Dashboard.
 * Se o arquivo ainda não foi processado (s3Key = null), chama processExamOnDemand primeiro.
 */
export async function getExamFileBuffer(
  examId: number,
  ipAddress?: string
): Promise<{ buffer: Buffer; mimeType: string; filename: string }> {
  // Processar sob demanda se necessário
  const exam = await getExamById(examId);
  if (!exam) throw new Error("Exame não encontrado");

  if (!exam.s3Key || !exam.encryptionIv || !exam.encryptionTag) {
    // Processar sob demanda
    await processExamOnDemand(examId, ipAddress);
  }

  // Buscar exame atualizado após processamento
  const updatedExam = await getExamById(examId);
  if (!updatedExam) throw new Error("Exame não encontrado após processamento");
  if (!updatedExam.s3Key || !updatedExam.encryptionIv || !updatedExam.encryptionTag) {
    throw new Error("Arquivo do exame não disponível após processamento");
  }

  const { storageGet } = await import("./storage");
  const { url } = await storageGet(updatedExam.s3Key);
  const response = await axios.get(url, { responseType: "arraybuffer", timeout: 30_000 });
  const encryptedBuffer = Buffer.from(response.data);
  const buffer = decryptBuffer(
    encryptedBuffer,
    updatedExam.encryptionIv,
    updatedExam.encryptionTag
  );

  return {
    buffer,
    mimeType: updatedExam.mimeType,
    filename: updatedExam.originalFilename ?? generateFilename(updatedExam.mimeType),
  };
}

/**
 * @deprecated Use registerExam + processExamOnDemand (Opção C) em vez disso.
 * Mantido para compatibilidade com testes existentes.
 */
export async function processExam(
  payload: TwilioMediaPayload,
  ipAddress?: string
): Promise<number> {
  return registerExam(payload, ipAddress);
}
