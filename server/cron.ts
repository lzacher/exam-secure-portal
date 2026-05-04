/**
 * Cron jobs do Portal Seguro de Exames.
 *
 * Jobs registrados:
 * - autoDownloadPendingExams: a cada 5 minutos, baixa exames com status=pending_download
 *   criados há mais de 30 minutos (antes que a URL do Twilio expire em ~4h).
 * - cleanupCompletedExams: executa diariamente às 03:00 (horário de Brasília)
 *   e deleta arquivos S3 de exames concluídos há mais de N dias (configurável).
 */

import { getDoctorConfig, listExamsForCleanup, deleteExamFile, listPendingDownloadExams, updateExam, createAuditLog, listExamsByPhone, deletePatient } from "./db";
import { processExamOnDemand } from "./examService";

const AUTO_DOWNLOAD_INTERVAL_MS = 5 * 60 * 1000;  // 5 minutos
const AUTO_DOWNLOAD_AFTER_MINUTES = 5;             // baixar após 5min do envio (temporário para teste; voltar para 30 em produção)

let cleanupTimer: ReturnType<typeof setTimeout> | null = null;
let keepAliveTimer: ReturnType<typeof setInterval> | null = null;
let autoDownloadTimer: ReturnType<typeof setInterval> | null = null;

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
 * Executa o download automático de exames com status=pending_download
 * criados há mais de AUTO_DOWNLOAD_AFTER_MINUTES minutos.
 * Em caso de falha, marca o exame como 'failed' com mensagem de erro.
 * Retorna a quantidade de exames processados com sucesso.
 */
export async function runAutoDownloadJob(): Promise<{ success: number; failed: number }> {
  const pending = await listPendingDownloadExams(AUTO_DOWNLOAD_AFTER_MINUTES);

  if (pending.length === 0) {
    console.log(`[Cron] AutoDownload: nenhum exame pendente há mais de ${AUTO_DOWNLOAD_AFTER_MINUTES} minutos.`);
    return { success: 0, failed: 0 };
  }

  console.log(`[Cron] AutoDownload: processando ${pending.length} exame(s) pendente(s)...`);

  let success = 0;
  let failed = 0;

  for (const exam of pending) {
    try {
      // Marcar como downloading para evitar processamento duplo
      await updateExam(exam.id, { status: "downloading" });

      await processExamOnDemand(exam.id);
      success++;
      console.log(`[Cron] AutoDownload: exame #${exam.id} (${exam.patientName ?? exam.patientPhone}) processado com sucesso.`);
    } catch (err: any) {
      failed++;
      const errorMsg = err?.message ?? "Erro desconhecido no download automático";
      console.error(`[Cron] AutoDownload: falha no exame #${exam.id} (${exam.patientName ?? exam.patientPhone}): ${errorMsg}`);

      // Marcar como error com mensagem de erro para exibir no dashboard
      await updateExam(exam.id, {
        status: "error",
        errorMessage: `Download automático falhou: ${errorMsg}`,
      }).catch(() => {});

      await createAuditLog({
        examId: exam.id,
        action: "exam_error",
        description: `Download automático falhou para ${exam.patientName ?? exam.patientPhone}: ${errorMsg}`,
        metadata: JSON.stringify({ phone: exam.patientPhone, patientName: exam.patientName }),
      }).catch(() => {});
    }
  }

  console.log(`[Cron] AutoDownload concluído: ${success} sucesso(s), ${failed} falha(s).`);
  return { success, failed };
}

/**
 * Executa a limpeza de exames concluídos elegíveis para deleção automática.
 * Após deletar os arquivos, verifica se o paciente não tem mais exames
 * e exclui o registro de contato (patient_sessions) para que o paciente
 * seja solicitado a se recadastrar no próximo contato via WhatsApp.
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

  // Coletar telefones únicos dos exames elegíveis para verificar após a limpeza
  const phonesAffected = new Set<string>();

  let deleted = 0;
  for (const exam of eligible) {
    try {
      await deleteExamFile((exam as any).id, "auto_cleanup", "cron");
      if ((exam as any).patientPhone) phonesAffected.add((exam as any).patientPhone);
      deleted++;
    } catch (err) {
      console.error(`[Cron] Erro ao deletar exame #${(exam as any).id}:`, err);
    }
  }

  // Para cada paciente afetado, verificar se ainda tem exames não-deletados.
  // Se não tiver, excluir o registro de contato para forçar recadastro.
  let contactsDeleted = 0;
  for (const phone of Array.from(phonesAffected)) {
    try {
      const remaining = await listExamsByPhone(phone, 1, 0);
      const hasActiveExams = remaining.some((e: any) => !e.deletedAt);
      if (!hasActiveExams) {
        await deletePatient(phone, "cron");
        contactsDeleted++;
        console.log(`[Cron] Contato ${phone} excluído (todos os exames removidos).`);
      }
    } catch (err) {
      console.error(`[Cron] Erro ao verificar/excluir contato ${phone}:`, err);
    }
  }

  console.log(`[Cron] Deleção automática concluída: ${deleted}/${eligible.length} exame(s) removido(s), ${contactsDeleted} contato(s) excluído(s).`);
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
 * Inicia todos os cron jobs.
 * Deve ser chamado uma vez na inicialização do servidor.
 */
export function startCronJobs(port = 3000) {
  console.log("[Cron] Iniciando jobs agendados...");

  // Job de download automático: a cada 5 minutos
  autoDownloadTimer = setInterval(async () => {
    try {
      await runAutoDownloadJob();
    } catch (err) {
      console.error("[Cron] Erro inesperado no job de download automático:", err);
    }
  }, AUTO_DOWNLOAD_INTERVAL_MS);
  console.log(`[Cron] AutoDownload agendado a cada ${AUTO_DOWNLOAD_INTERVAL_MS / 60000} minutos (exames pendentes há >${AUTO_DOWNLOAD_AFTER_MINUTES}min).`);

  // Job de limpeza diária: às 03:00 BRT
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
  if (autoDownloadTimer) {
    clearInterval(autoDownloadTimer);
    autoDownloadTimer = null;
  }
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
