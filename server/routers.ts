import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { COOKIE_NAME } from "@shared/const";
import { getSessionCookieOptions } from "./_core/cookies";
import { systemRouter } from "./_core/systemRouter";
import { protectedProcedure, publicProcedure, router } from "./_core/trpc";
import {
  countAuditLogs,
  countExams,
  createAuditLog,
  deleteExamFile,
  getExamById,
  getExamStats,
  getDoctorConfig,
  getPatientCpf,
  listAuditLogs,
  listExams,
  listExamsByPhone,
  listPatients,
  updateExam,
  upsertDoctorConfig,
  deletePatient,
  deletePatients,
  listAiConversationLogs,
  countAiConversationLogs,
  listAiConversationsByPhone,
  listAiConversationPatients,
} from "./db";
import { processExamOnDemand } from "./examService";
import { runCleanupJob } from "./cron";
import { storageGet } from "./storage";
import { decryptBuffer } from "./crypto";

const adminProcedure = protectedProcedure.use(({ ctx, next }) => {
  if (ctx.user.role !== "admin") {
    throw new TRPCError({ code: "FORBIDDEN", message: "Acesso restrito a administradores." });
  }
  return next({ ctx });
});

/** Envia mensagem WhatsApp ao paciente via Twilio REST API */
async function sendWhatsAppReply(to: string, message: string): Promise<void> {
  const accountSid = process.env.TWILIO_ACCOUNT_SID;
  const authToken = process.env.TWILIO_AUTH_TOKEN;
  const from = process.env.TWILIO_WHATSAPP_FROM;

  if (!accountSid || !authToken || !from) {
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "Credenciais Twilio não configuradas.",
    });
  }

  const toFormatted = to.startsWith("whatsapp:") ? to : `whatsapp:${to}`;
  const fromFormatted = from.startsWith("whatsapp:") ? from : `whatsapp:${from}`;

  const params = new URLSearchParams({
    To: toFormatted,
    From: fromFormatted,
    Body: message,
  });

  const response = await fetch(
    `https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`,
    {
      method: "POST",
      headers: {
        Authorization: `Basic ${Buffer.from(`${accountSid}:${authToken}`).toString("base64")}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: params.toString(),
    }
  );

  if (!response.ok) {
    const body = await response.text().catch(() => response.statusText);
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: `Falha ao enviar WhatsApp: ${response.status} ${body}`,
    });
  }
}

export const appRouter = router({
  system: systemRouter,

  auth: router({
    me: publicProcedure.query((opts) => opts.ctx.user),
    logout: publicProcedure.mutation(({ ctx }) => {
      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
      return { success: true } as const;
    }),
  }),

  // ─── Exames ────────────────────────────────────────────────────────────────
  exams: router({
    list: adminProcedure
      .input(z.object({ limit: z.number().min(1).max(100).default(50), offset: z.number().min(0).default(0) }))
      .query(async ({ input, ctx }) => {
        const [items, total] = await Promise.all([
          listExams(input.limit, input.offset),
          countExams(),
        ]);
        await createAuditLog({
          action: "admin_viewed_exam",
          description: `Admin visualizou lista de exames`,
          performedBy: ctx.user.email ?? ctx.user.openId,
          ipAddress: ctx.req.ip,
        });
        return { items, total };
      }),

    getById: adminProcedure
      .input(z.object({ id: z.number() }))
      .query(async ({ input, ctx }) => {
        const exam = await getExamById(input.id);
        if (!exam) throw new TRPCError({ code: "NOT_FOUND", message: "Exame não encontrado." });
        await createAuditLog({
          examId: input.id,
          action: "admin_viewed_exam",
          description: `Admin visualizou exame #${input.id}`,
          performedBy: ctx.user.email ?? ctx.user.openId,
          ipAddress: ctx.req.ip,
        });
        return exam;
      }),

    /**
     * Retorna o arquivo descriptografado como base64 para visualização/download no Dashboard.
     * Atualiza automaticamente o status para 'downloaded' na primeira vez.
     */
    getFileData: adminProcedure
      .input(z.object({ id: z.number() }))
      .query(async ({ input, ctx }) => {
        let exam = await getExamById(input.id);
        if (!exam) throw new TRPCError({ code: "NOT_FOUND", message: "Exame não encontrado." });

        // Se o arquivo ainda não foi processado (Opção C: download sob demanda)
        if (!exam.s3Key || !exam.encryptionIv || !exam.encryptionTag) {
          if (!exam.twilioMediaUrl) {
            throw new TRPCError({
              code: "NOT_FOUND",
              message: "Arquivo do exame não disponível (arquivo removido ou URL Twilio expirada).",
            });
          }
          // Processar sob demanda: download + criptografia + S3
          try {
            await processExamOnDemand(input.id, ctx.req.ip);
          } catch (err: any) {
            throw new TRPCError({
              code: "INTERNAL_SERVER_ERROR",
              message: `Erro ao processar arquivo: ${err?.message ?? "Erro desconhecido"}`,
            });
          }
          // Recarregar exame após processamento
          exam = await getExamById(input.id);
          if (!exam || !exam.s3Key || !exam.encryptionIv || !exam.encryptionTag) {
            throw new TRPCError({
              code: "INTERNAL_SERVER_ERROR",
              message: "Falha ao processar arquivo do exame.",
            });
          }
        }

        const { url } = await storageGet(exam.s3Key);
        const axios = (await import("axios")).default;
        const response = await axios.get(url, { responseType: "arraybuffer", timeout: 30_000 });
        const encryptedBuffer = Buffer.from(response.data);
        const fileBuffer = decryptBuffer(encryptedBuffer, exam.encryptionIv, exam.encryptionTag);

        // Atualizar status para 'downloaded' se ainda estiver como 'received'
        if (exam.clinicalStatus === "received") {
          await updateExam(input.id, { clinicalStatus: "downloaded" });
        }

        await createAuditLog({
          examId: input.id,
          action: "admin_viewed_file",
          description: `Admin visualizou/baixou arquivo do exame #${input.id}`,
          performedBy: ctx.user.email ?? ctx.user.openId,
          ipAddress: ctx.req.ip,
          metadata: JSON.stringify({ mimeType: exam.mimeType }),
        });

        return {
          base64: fileBuffer.toString("base64"),
          mimeType: exam.mimeType,
          filename: exam.originalFilename ?? `exame-${input.id}`,
        };
      }),

    /**
     * Envia resposta ao paciente via WhatsApp, atualiza banco e envia e-mail de confirmação.
     */
    replyToPatient: adminProcedure
      .input(z.object({
        id: z.number(),
        message: z.string().min(1).max(4096),
      }))
      .mutation(async ({ input, ctx }) => {
        const exam = await getExamById(input.id);
        if (!exam) throw new TRPCError({ code: "NOT_FOUND", message: "Exame não encontrado." });

        await sendWhatsAppReply(exam.patientPhone, input.message);

        await updateExam(input.id, {
          replyText: input.message,
          repliedAt: new Date(),
          replySent: 1,
          clinicalStatus: "completed",
        });

        await createAuditLog({
          examId: input.id,
          action: "exam_replied",
          description: `Médico respondeu ao paciente ${exam.patientPhone} via WhatsApp`,
          performedBy: ctx.user.email ?? ctx.user.openId,
          ipAddress: ctx.req.ip,
          metadata: JSON.stringify({ patientPhone: exam.patientPhone }),
        });

        return { success: true };
      }),

    /**
     * Atualiza o status do exame (recebido → baixado → pendente → concluído).
     */
    updateClinicalStatus: adminProcedure
      .input(z.object({
        id: z.number(),
        clinicalStatus: z.enum(["received", "downloaded", "pending", "in_review", "completed"]),
      }))
      .mutation(async ({ input, ctx }) => {
        const exam = await getExamById(input.id);
        if (!exam) throw new TRPCError({ code: "NOT_FOUND", message: "Exame não encontrado." });

        await updateExam(input.id, { clinicalStatus: input.clinicalStatus });

        const statusLabels: Record<string, string> = {
          received: "Recebido",
          downloaded: "Baixado",
          pending: "Pendente",
          in_review: "Em Análise",
          completed: "Concluído",
        };

        await createAuditLog({
          examId: input.id,
          action: "exam_status_changed",
          description: `Status do exame #${input.id} alterado para "${statusLabels[input.clinicalStatus]}" por ${ctx.user.email ?? ctx.user.openId}`,
          performedBy: ctx.user.email ?? ctx.user.openId,
          ipAddress: ctx.req.ip,
          metadata: JSON.stringify({ clinicalStatus: input.clinicalStatus }),
        });

        return { success: true };
      }),

    /**
     * Deleção híbrida: remove arquivo S3, preserva metadados de auditoria.
     * Pode ser executada em qualquer status.
     */
    deleteFile: adminProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ input, ctx }) => {
        const exam = await getExamById(input.id);
        if (!exam) throw new TRPCError({ code: "NOT_FOUND", message: "Exame não encontrado." });
        if (exam.deletedAt) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Arquivo já foi removido." });
        }
        await deleteExamFile(input.id, "manual", ctx.user.email ?? ctx.user.openId);
        return { success: true };
      }),

    /**
     * Executa manualmente o job de limpeza automática de exames concluídos.
     */
    runCleanup: adminProcedure
      .mutation(async () => {
        const count = await runCleanupJob();
        return { success: true, deleted: count };
      }),

    stats: adminProcedure.query(async () => {
      return getExamStats();
    }),
  }),

  // ─── Configurações do Médico ───────────────────────────────────────────────
  config: router({
    get: adminProcedure.query(async () => {
      return getDoctorConfig();
    }),

    upsert: adminProcedure
      .input(
        z.object({
          doctorName: z.string().min(2).max(256),
          doctorEmail: z.string().email().max(320).optional(),
          doctorCrm: z.string().max(32).optional(),
          specialty: z.string().max(128).optional(),
          maxFileSizeBytes: z.number().min(1024).max(50 * 1024 * 1024).optional(),
          autoDeleteDays: z.number().min(0).max(365).optional(),
        })
      )
      .mutation(async ({ input, ctx }) => {
        const data = {
          doctorName: input.doctorName,
          doctorEmail: input.doctorEmail ?? "",
          doctorCrm: input.doctorCrm ?? null,
          specialty: input.specialty ?? null,
          maxFileSizeBytes: input.maxFileSizeBytes ?? 10 * 1024 * 1024,
          autoDeleteDays: input.autoDeleteDays ?? 0,
        };
        const id = await upsertDoctorConfig(data);
        await createAuditLog({
          action: "config_updated",
          description: `Configuração do médico atualizada`,
          performedBy: ctx.user.email ?? ctx.user.openId,
          metadata: JSON.stringify({
            doctorEmail: input.doctorEmail,
            autoDeleteDays: data.autoDeleteDays,
          }),
        });
        return { success: true, id };
      }),

    updateAiConfig: adminProcedure
      .input(
        z.object({
          aiEnabled: z.boolean(),
          geminiApiKey: z.string().max(256).optional(),
          aiClinicInfo: z.string().max(2000).optional(),
        })
      )
      .mutation(async ({ input, ctx }) => {
        const existing = await getDoctorConfig();
        if (!existing) throw new TRPCError({ code: "NOT_FOUND", message: "Configuração não encontrada" });
        await upsertDoctorConfig({
          ...existing,
          aiEnabled: input.aiEnabled ? 1 : 0,
          geminiApiKey: input.geminiApiKey !== undefined ? input.geminiApiKey : (existing.geminiApiKey ?? null),
          aiClinicInfo: input.aiClinicInfo !== undefined ? input.aiClinicInfo : (existing.aiClinicInfo ?? null),
        });
        await createAuditLog({
          action: "config_updated",
          description: `Agente IA ${input.aiEnabled ? "ativado" : "desativado"}`,
          performedBy: ctx.user.email ?? ctx.user.openId,
        });
        return { success: true };
      }),
  }),

  // ─── Pacientes ────────────────────────────────────────────────────────────
  patients: router({
    /**
     * Lista todos os pacientes agrupados por telefone, com nome, CPF e estatísticas.
     */
    list: adminProcedure.query(async () => {
      return listPatients();
    }),

    /**
     * Retorna o histórico completo de exames de um paciente pelo telefone.
     */
    getHistory: adminProcedure
      .input(z.object({
        phone: z.string(),
        limit: z.number().min(1).max(100).default(50),
        offset: z.number().min(0).default(0),
      }))
      .query(async ({ input }) => {
        const [items, cpf] = await Promise.all([
          listExamsByPhone(input.phone, input.limit, input.offset),
          getPatientCpf(input.phone),
        ]);
        return { items, cpf };
      }),

    /**
     * Exclui um contato (nome, CPF, telefone) e todos os seus exames.
     * Na próxima mensagem do paciente, o agente solicitará nome e CPF novamente.
     */
    deleteContact: adminProcedure
      .input(z.object({ phone: z.string() }))
      .mutation(async ({ input, ctx }) => {
        const deleted = await deletePatient(input.phone, ctx.user.email ?? ctx.user.openId);
        return { success: true, examsDeleted: deleted };
      }),

    /**
     * Exclui múltiplos contatos em lote.
     */
    deleteContacts: adminProcedure
      .input(z.object({ phones: z.array(z.string()).min(1).max(100) }))
      .mutation(async ({ input, ctx }) => {
        const total = await deletePatients(input.phones, ctx.user.email ?? ctx.user.openId);
        return { success: true, examsDeleted: total, contactsDeleted: input.phones.length };
      }),
  }),

  // ─── Logs de Auditoria ─────────────────────────────────────────────────────
  audit: router({
    list: adminProcedure
      .input(z.object({ limit: z.number().min(1).max(200).default(100), offset: z.number().min(0).default(0) }))
      .query(async ({ input }) => {
        const [items, total] = await Promise.all([
          listAuditLogs(input.limit, input.offset),
          countAuditLogs(),
        ]);
        return { items, total };
      }),
  }),

  // ─── Histórico de Conversas IA ─────────────────────────────────────────────
  aiConversations: router({
    /**
     * Lista todas as mensagens de conversa com a IA, paginadas.
     */
    list: adminProcedure
      .input(z.object({
        limit: z.number().min(1).max(200).default(50),
        offset: z.number().min(0).default(0),
        phone: z.string().optional(),
      }))
      .query(async ({ input }) => {
        if (input.phone) {
          const items = await listAiConversationsByPhone(input.phone, input.limit);
          return { items, total: items.length };
        }
        const [items, total] = await Promise.all([
          listAiConversationLogs(input.limit, input.offset),
          countAiConversationLogs(),
        ]);
        return { items, total };
      }),

    /**
     * Lista pacientes distintos que tiveram conversa com a IA.
     */
    patients: adminProcedure.query(async () => {
      return listAiConversationPatients();
    }),
  }),
});

export type AppRouter = typeof appRouter;
