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
  getExamById,
  getExamStats,
  getDoctorConfig,
  listAuditLogs,
  listExams,
  updateExam,
  upsertDoctorConfig,
} from "./db";
import { resendExamEmail, sendWhatsAppReply } from "./examService";
import { storageGet } from "./storage";
import { decryptBuffer } from "./crypto";

const adminProcedure = protectedProcedure.use(({ ctx, next }) => {
  if (ctx.user.role !== "admin") {
    throw new TRPCError({ code: "FORBIDDEN", message: "Acesso restrito a administradores." });
  }
  return next({ ctx });
});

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
     * Retorna uma URL temporária assinada para download/visualização do arquivo
     * descriptografado. O arquivo é descriptografado no servidor e enviado como
     * base64 para renderização segura no frontend.
     */
    getFileData: adminProcedure
      .input(z.object({ id: z.number() }))
      .query(async ({ input, ctx }) => {
        const exam = await getExamById(input.id);
        if (!exam) throw new TRPCError({ code: "NOT_FOUND", message: "Exame não encontrado." });
        if (!exam.s3Key || !exam.encryptionIv || !exam.encryptionTag) {
          throw new TRPCError({ code: "NOT_FOUND", message: "Arquivo do exame não disponível." });
        }

        // Baixar do S3 e descriptografar
        const { url } = await storageGet(exam.s3Key);
        const axios = (await import("axios")).default;
        const response = await axios.get(url, { responseType: "arraybuffer", timeout: 30_000 });
        const encryptedBuffer = Buffer.from(response.data);
        const fileBuffer = decryptBuffer(encryptedBuffer, exam.encryptionIv, exam.encryptionTag);

        await createAuditLog({
          examId: input.id,
          action: "admin_viewed_file",
          description: `Admin visualizou arquivo do exame #${input.id} no Dashboard`,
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
     * Envia uma resposta ao paciente via WhatsApp e registra no banco.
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
     * Atualiza o status clínico do exame (Recebido, Em Análise, Concluído).
     */
    updateClinicalStatus: adminProcedure
      .input(z.object({
        id: z.number(),
        clinicalStatus: z.enum(["received", "in_review", "completed"]),
      }))
      .mutation(async ({ input, ctx }) => {
        const exam = await getExamById(input.id);
        if (!exam) throw new TRPCError({ code: "NOT_FOUND", message: "Exame não encontrado." });

        await updateExam(input.id, { clinicalStatus: input.clinicalStatus });

        const statusLabels: Record<string, string> = {
          received: "Recebido",
          in_review: "Em Análise",
          completed: "Concluído",
        };

        await createAuditLog({
          examId: input.id,
          action: "exam_status_changed",
          description: `Status clínico do exame #${input.id} alterado para "${statusLabels[input.clinicalStatus]}" por ${ctx.user.email ?? ctx.user.openId}`,
          performedBy: ctx.user.email ?? ctx.user.openId,
          ipAddress: ctx.req.ip,
          metadata: JSON.stringify({ clinicalStatus: input.clinicalStatus }),
        });

        return { success: true };
      }),

    resend: adminProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ input, ctx }) => {
        await resendExamEmail(input.id, ctx.user.email ?? ctx.user.openId);
        return { success: true };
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
          doctorEmail: z.string().email().max(320),
          doctorCrm: z.string().max(32).optional(),
          specialty: z.string().max(128).optional(),
          fromEmail: z.string().email().max(320).optional(),
          fromName: z.string().max(128).optional(),
          maxFileSizeBytes: z.number().min(1024).max(50 * 1024 * 1024).optional(),
          pushNotificationsEnabled: z.boolean().optional(),
          emailAttachmentEnabled: z.boolean().optional(),
        })
      )
      .mutation(async ({ input, ctx }) => {
        const data = {
          doctorName: input.doctorName,
          doctorEmail: input.doctorEmail,
          doctorCrm: input.doctorCrm ?? null,
          specialty: input.specialty ?? null,
          fromEmail: input.fromEmail ?? "exames@noreply.com",
          fromName: input.fromName ?? "Portal Seguro de Exames",
          maxFileSizeBytes: input.maxFileSizeBytes ?? 10 * 1024 * 1024,
          pushNotificationsEnabled: input.pushNotificationsEnabled ? 1 : 0,
          emailAttachmentEnabled: input.emailAttachmentEnabled !== false ? 1 : 0,
        };
        const id = await upsertDoctorConfig(data);
        await createAuditLog({
          action: "config_updated",
          description: `Configuração do médico atualizada`,
          performedBy: ctx.user.email ?? ctx.user.openId,
          metadata: JSON.stringify({
            doctorEmail: input.doctorEmail,
            emailAttachmentEnabled: data.emailAttachmentEnabled,
          }),
        });
        return { success: true, id };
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
});

export type AppRouter = typeof appRouter;
