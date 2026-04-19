/**
 * Cron jobs do Portal Seguro de Exames.
 *
 * Atualmente registrado:
 * - cleanupCompletedExams: executa diariamente às 03:00 (horário de Brasília)
 *   e deleta arquivos S3 de exames concluídos há mais de N dias (configurável).
 */

import { getDoctorConfig, listExamsForCleanup, deleteExamFile } from "./db";

let cleanupTimer: ReturnType<typeof setTimeout> | null = null;
let keepAliveTimer: ReturnType<typeof setInterval> | null = null;

/**
 * Faz um ping no próprio servidor para evitar hibernação (cold start).
 * Chamado a cada 4 minutos pelo keep-alive.
 */
async function pingServer(port: number): Promise<void> {
  try {
    const url = `http://localhost:${port}/api/trpc/system.health?input=${encodeURIComponent(JSON.stringify({ json: { timestamp: Date.now() } }))}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
    if (res.ok) {
      console.log(`[KeepAlive] Ping OK — servidor ativo (${new Date().toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo' })})`);
    } else {
      console.warn(`[KeepAlive] Ping retornou status ${res.status}`);
    }
  } catch (err) {
    console.warn('[KeepAlive] Ping falhou:', (err as Error).message);
  }
}

/**
 * Calcula os milissegundos até o próximo horário alvo (hora local do servidor).
 * Usamos 03:00 BRT — o servidor deve estar em UTC-3 ou ajustar conforme necessário.
 */
function msUntilNextRun(targetHour = 3, targetMinute = 0): number {
  const now = new Date();
  const next = new Date(now);
  next.setHours(targetHour, targetMinute, 0, 0);
  if (next <= now) {
    next.setDate(next.getDate() + 1);
  }
  return next.getTime() - now.getTime();
}

/**
 * Executa a limpeza de exames concluídos elegíveis para deleção automática.
 * Retorna a quantidade de exames processados.
 */
export async function runCleanupJob(): Promise<number> {
  const config = await getDoctorConfig();
  if (!config) return 0;

  const days = config.autoDeleteDays ?? 0;
  if (days <= 0) {
    console.log("[Cron] Deleção automática desativada (autoDeleteDays = 0).");
    return 0;
  }

  const eligible = await listExamsForCleanup(days);
  if (eligible.length === 0) {
    console.log(`[Cron] Nenhum exame elegível para deleção (prazo: ${days} dias).`);
    return 0;
  }

  console.log(`[Cron] Iniciando deleção automática de ${eligible.length} exame(s) concluído(s) há mais de ${days} dia(s).`);

  let deleted = 0;
  for (const { id } of eligible) {
    try {
      await deleteExamFile(id, "auto_cleanup", "cron");
      deleted++;
    } catch (err) {
      console.error(`[Cron] Erro ao deletar exame #${id}:`, err);
    }
  }

  console.log(`[Cron] Deleção automática concluída: ${deleted}/${eligible.length} exame(s) removido(s).`);
  return deleted;
}

/**
 * Agenda o próximo ciclo do cron de limpeza.
 * Chama runCleanupJob e reagenda para o dia seguinte.
 */
function scheduleNextCleanup() {
  const delay = msUntilNextRun(3, 0);
  const nextRun = new Date(Date.now() + delay);
  console.log(`[Cron] Próxima limpeza automática agendada para: ${nextRun.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}`);

  cleanupTimer = setTimeout(async () => {
    try {
      await runCleanupJob();
    } catch (err) {
      console.error("[Cron] Erro inesperado no job de limpeza:", err);
    } finally {
      scheduleNextCleanup(); // reagenda para o próximo dia
    }
  }, delay);
}

/**
 * Inicia o cron de limpeza automática.
 * Deve ser chamado uma vez na inicialização do servidor.
 */
export function startCronJobs(port = 3000) {
  console.log("[Cron] Iniciando jobs agendados...");
  scheduleNextCleanup();

  // Keep-alive: ping a cada 4 minutos para evitar hibernação do servidor
  const KEEP_ALIVE_MS = 4 * 60 * 1000; // 4 minutos
  keepAliveTimer = setInterval(() => pingServer(port), KEEP_ALIVE_MS);
  console.log(`[KeepAlive] Ping agendado a cada ${KEEP_ALIVE_MS / 60000} minutos para evitar cold start.`);
}

/**
 * Para todos os cron jobs (útil em testes).
 */
export function stopCronJobs() {
  if (cleanupTimer) {
    clearTimeout(cleanupTimer);
    cleanupTimer = null;
  }
  if (keepAliveTimer) {
    clearInterval(keepAliveTimer);
    keepAliveTimer = null;
  }
  console.log("[Cron] Jobs agendados encerrados.");
}
