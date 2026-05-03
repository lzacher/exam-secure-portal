import { z } from "zod";
import { publicProcedure, router } from "./trpc";

/**
 * Router de sistema — apenas health check.
 * O procedure notifyOwner foi removido pois depende da infraestrutura
 * de notificações do Manus (BUILT_IN_FORGE_API), não disponível em VPS.
 */
export const systemRouter = router({
  health: publicProcedure
    .input(
      z.object({
        timestamp: z.number().min(0, "timestamp cannot be negative"),
      })
    )
    .query(() => ({
      ok: true,
    })),
});
