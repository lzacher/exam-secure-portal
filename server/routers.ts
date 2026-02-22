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
  upsertDoctorConfig,
} from "./db";
import { resendExamEmail } from "./examService";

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
        };
        const id = await upsertDoctorConfig(data);
        await createAuditLog({
          action: "config_updated",
          description: `Configuração do médico atualizada`,
          performedBy: ctx.user.email ?? ctx.user.openId,
          metadata: JSON.stringify({ doctorEmail: input.doctorEmail }),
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
