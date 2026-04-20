/**
 * Testes do job de download automático de exames pendentes.
 * Verifica que o runAutoDownloadJob processa exames received (sem s3Key)
 * com mais de 5 minutos (TESTE) e trata falhas corretamente.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

// ── Mocks ─────────────────────────────────────────────────────────────────────

vi.mock("./db", () => ({
  listPendingDownloadExams: vi.fn(),
  updateExam: vi.fn(),
  createAuditLog: vi.fn(),
}));

vi.mock("./examService", () => ({
  processExamOnDemand: vi.fn(),
}));

import { runAutoDownloadJob } from "./cron";
import { listPendingDownloadExams, updateExam, createAuditLog } from "./db";
import { processExamOnDemand } from "./examService";

const mockListPending = vi.mocked(listPendingDownloadExams);
const mockUpdateExam = vi.mocked(updateExam);
const mockCreateAuditLog = vi.mocked(createAuditLog);
const mockProcessOnDemand = vi.mocked(processExamOnDemand);

// ── Helpers ───────────────────────────────────────────────────────────────────

function makeExam(id: number, overrides: Record<string, unknown> = {}) {
  return {
    id,
    patientPhone: `whatsapp:+5551999990${String(id).padStart(3, "0")}`,
    patientName: `Paciente ${id}`,
    twilioMediaUrl: `https://api.twilio.com/media/${id}`,
    status: "received",
    mimeType: "application/pdf",
    ...overrides,
  };
}

// ── Testes ────────────────────────────────────────────────────────────────────

describe("runAutoDownloadJob", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUpdateExam.mockResolvedValue(undefined as any);
    mockCreateAuditLog.mockResolvedValue(undefined as any);
  });

  it("retorna { success: 0, failed: 0 } quando não há exames pendentes", async () => {
    mockListPending.mockResolvedValue([]);

    const result = await runAutoDownloadJob();

    expect(result).toEqual({ success: 0, failed: 0 });
    expect(mockProcessOnDemand).not.toHaveBeenCalled();
  });

  it("processa um exame pendente com sucesso", async () => {
    const exam = makeExam(1);
    mockListPending.mockResolvedValue([exam as any]);
    mockProcessOnDemand.mockResolvedValue(undefined);

    const result = await runAutoDownloadJob();

    expect(result).toEqual({ success: 1, failed: 0 });
    // Deve marcar como auto_downloading antes de processar
    expect(mockUpdateExam).toHaveBeenCalledWith(1, { status: "auto_downloading" });
    expect(mockProcessOnDemand).toHaveBeenCalledWith(1);
  });

  it("processa múltiplos exames pendentes", async () => {
    const exams = [makeExam(1), makeExam(2), makeExam(3)];
    mockListPending.mockResolvedValue(exams as any);
    mockProcessOnDemand.mockResolvedValue(undefined);

    const result = await runAutoDownloadJob();

    expect(result).toEqual({ success: 3, failed: 0 });
    expect(mockProcessOnDemand).toHaveBeenCalledTimes(3);
  });

  it("marca exame como failed quando processExamOnDemand lança erro", async () => {
    const exam = makeExam(42);
    mockListPending.mockResolvedValue([exam as any]);
    mockProcessOnDemand.mockRejectedValue(new Error("URL do Twilio expirada"));

    const result = await runAutoDownloadJob();

    expect(result).toEqual({ success: 0, failed: 1 });
    // Deve marcar como failed com mensagem de erro
    expect(mockUpdateExam).toHaveBeenCalledWith(42, {
      status: "failed",
      errorMessage: expect.stringContaining("URL do Twilio expirada"),
    });
    // Deve registrar no log de auditoria
    expect(mockCreateAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        examId: 42,
        action: "exam_error",
        description: expect.stringContaining("URL do Twilio expirada"),
      })
    );
  });

  it("continua processando os demais exames após uma falha parcial", async () => {
    const exams = [makeExam(1), makeExam(2), makeExam(3)];
    mockListPending.mockResolvedValue(exams as any);
    // Exame 2 falha, 1 e 3 têm sucesso
    mockProcessOnDemand
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error("Timeout"))
      .mockResolvedValueOnce(undefined);

    const result = await runAutoDownloadJob();

    expect(result).toEqual({ success: 2, failed: 1 });
    expect(mockProcessOnDemand).toHaveBeenCalledTimes(3);
    // Exame 2 deve ser marcado como failed
    expect(mockUpdateExam).toHaveBeenCalledWith(2, {
      status: "failed",
      errorMessage: expect.stringContaining("Timeout"),
    });
  });

  it("chama listPendingDownloadExams com 5 minutos (modo teste)", async () => {
    mockListPending.mockResolvedValue([]);

    await runAutoDownloadJob();

    expect(mockListPending).toHaveBeenCalledWith(5);
  });
});
