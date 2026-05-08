/**
 * Testes do Agente Conversacional WhatsApp v2 — Portal Seguro de Exames
 *
 * Este arquivo é a especificação executável completa do agente v2.
 * Inclui todos os cenários do v1 (37 passando) + os 13 cenários TODO
 * agora implementados como testes ativos.
 *
 * ESTADO ESPERADO AO RODAR AGORA:
 *   - Testes das Suites 1, 2, 4, 7 e 8: passam (comportamento já existe)
 *   - Testes das Suites 3, 5 e 6: FALHAM (especificação do agente v2)
 *
 * Quando o agente v2 for implementado em webhookTwilio.ts, todos os
 * testes deste arquivo devem passar sem modificação.
 *
 * Novos estados da máquina de estados (agente v2):
 *   - "awaiting_name"  → aguardando nome completo (primeiro contato)
 *   - "awaiting_cpf"   → nome coletado, aguardando CPF
 *   - "ready"          → cadastro completo, pode enviar exames
 *   - "waiting_more"   → arquivo recebido, aguardando SIM/NÃO
 *
 * Novos campos em patient_sessions (agente v2):
 *   - cpf: varchar(11)        → CPF sem formatação
 *   - sessionState: enum      → estado detalhado da conversa
 *   - examsInSession: int     → contador de arquivos na sessão atual
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import express from "express";
import request from "supertest";
import { twilioWebhookRouter } from "./webhookTwilio";

// ── Constantes de teste ────────────────────────────────────────────────────────

const CPF_VALIDO        = "52998224725";
const CPF_VALIDO_2      = "11144477735";
const CPF_VALIDO_3      = "29398843820";
const CPF_INVALIDO      = "11111111111";
const CPF_FORMATADO     = "529.982.247-25"; // mesmo que CPF_VALIDO com máscara
const CPF_CURTO         = "1234567890";     // 10 dígitos
const CPF_LETRAS        = "529.982.247-2A";

const FONE_1 = "whatsapp:+5551999990001";
const FONE_2 = "whatsapp:+5551999990002";

// ── Fábricas de sessão ─────────────────────────────────────────────────────────

const sessaoNula = () => null;

const sessaoAguardandoNome = () => ({
  id: 1, phone: FONE_1,
  patientName: null, state: "new" as const,
  cpf: null, sessionState: "awaiting_name",
  examsInSession: 0,
  createdAt: new Date(), updatedAt: new Date(),
});

const sessaoAguardandoCPF = (nome = "João Da Silva") => ({
  id: 1, phone: FONE_1,
  patientName: nome, state: "named" as const,
  cpf: null, sessionState: "awaiting_cpf",
  examsInSession: 0,
  createdAt: new Date(), updatedAt: new Date(),
});

const sessaoPronta = (nome = "João Da Silva", cpf = CPF_VALIDO) => ({
  id: 1, phone: FONE_1,
  patientName: nome, state: "named" as const,
  cpf, sessionState: "ready",
  examsInSession: 0,
  createdAt: new Date(), updatedAt: new Date(),
});

const sessaoAguardandoMais = (examsInSession = 1) => ({
  id: 1, phone: FONE_1,
  patientName: "João Da Silva", state: "named" as const,
  cpf: CPF_VALIDO, sessionState: "waiting_more",
  examsInSession,
  createdAt: new Date(), updatedAt: new Date(),
});

// ── Mocks ──────────────────────────────────────────────────────────────────────

vi.mock("./db", () => ({
  getPatientSession:      vi.fn(),
  upsertPatientSession:   vi.fn(),
  updateExamsPatientName: vi.fn(),
  countExamsByPhone:      vi.fn().mockResolvedValue(0),
  deleteExamFile:         vi.fn(),
  listExamsForCleanup:    vi.fn().mockResolvedValue([]),
  getDoctorConfig: vi.fn().mockResolvedValue({
    doctorName: "Dr. Leonardo Zacher",
    doctorEmail: "dr@example.com",
    maxFileSizeBytes: 10485760,
    emailNotificationEnabled: 1,
    emailAttachmentEnabled: 1,
    autoDeleteDays: 0,
  }),
  insertAuditLog: vi.fn(),
  createAiConversationLog: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("./geminiAgent", () => ({
  getAIResponse: vi.fn().mockResolvedValue(null),
}));

vi.mock("./examService", () => ({
  registerExam:                 vi.fn().mockResolvedValue(42),
  processExam:                  vi.fn().mockResolvedValue(42), // compat
  sendExamEmail:                vi.fn().mockResolvedValue(true),
  sendReplyConfirmationEmail:   vi.fn().mockResolvedValue(true),
}));

// Mock do Twilio: suporta tanto validateRequest (estático) quanto twilio(sid, token) (REST client)
// NOTA: vi.mock é hoisted ao topo — não usar variáveis externas no factory.
vi.mock("twilio", () => {
  const messagesCreate = vi.fn().mockResolvedValue({ sid: "SM_test" });
  // Função construtora: twilio(sid, token) → client com messages.create
  const twilioFn = vi.fn().mockReturnValue({
    messages: { create: messagesCreate },
  });
  // Propriedade estática: twilio.validateRequest
  (twilioFn as any).validateRequest = vi.fn().mockReturnValue(true);
  return { default: twilioFn };
});

import twilio from "twilio";
import { getPatientSession, upsertPatientSession } from "./db";
import { registerExam, processExam } from "./examService";

/** Acessa o mock de messages.create via a função construtora mockada */
function getMessagesCreate() {
  const client = vi.mocked(twilio).mock.results[vi.mocked(twilio).mock.results.length - 1]?.value;
  return client?.messages?.create as ReturnType<typeof vi.fn> | undefined;
}

// ── Helpers HTTP ───────────────────────────────────────────────────────────────

function criarApp() {
  const app = express();
  app.use(express.urlencoded({ extended: true }));
  app.use(express.json());
  app.use("/api/webhook", twilioWebhookRouter);
  return app;
}

function texto(app: ReturnType<typeof criarApp>, from: string, body: string) {
  return request(app)
    .post("/api/webhook/twilio")
    .send({ MessageSid: `SM${Math.random().toString(36).slice(2)}`,
            From: from, Body: body, NumMedia: "0" })
    .set("Content-Type", "application/x-www-form-urlencoded")
    .set("X-Twilio-Signature", "sig");
}

function arquivo(
  app: ReturnType<typeof criarApp>,
  from: string,
  mimeType = "application/pdf",
  bytes = 500 * 1024,
) {
  return request(app)
    .post("/api/webhook/twilio")
    .send({ MessageSid: `SM${Math.random().toString(36).slice(2)}`,
            From: from, Body: "",
            NumMedia: "1",
            MediaUrl0: `https://api.twilio.com/media/test-${Date.now()}.pdf`,
            MediaContentType0: mimeType,
            MediaSize0: String(bytes) })
    .set("Content-Type", "application/x-www-form-urlencoded")
    .set("X-Twilio-Signature", "sig");
}

// ── Utilitário de validação de CPF (copiado do agente v2) ─────────────────────

export function validarCPF(cpf: string): boolean {
  const n = cpf.replace(/\D/g, "");
  if (n.length !== 11) return false;
  if (/^(\d)\1{10}$/.test(n)) return false;
  const calc = (base: string, peso: number) => {
    const s = base.split("").reduce((a, d, i) => a + parseInt(d) * (peso - i), 0);
    const r = s % 11;
    return r < 2 ? 0 : 11 - r;
  };
  const d1 = calc(n.slice(0, 9), 10);
  const d2 = calc(n.slice(0, 10), 11);
  return parseInt(n[9]) === d1 && parseInt(n[10]) === d2;
}

// ══════════════════════════════════════════════════════════════════════════════
// SUITE 1 — Validação de CPF (unitária, sem HTTP) — 9 testes
// ══════════════════════════════════════════════════════════════════════════════

describe("validarCPF()", () => {
  it("aceita CPF válido sem formatação",                () => expect(validarCPF(CPF_VALIDO)).toBe(true));
  it("aceita CPF válido com pontos e traço",            () => expect(validarCPF(CPF_FORMATADO)).toBe(true));
  it("aceita segundo CPF válido",                       () => expect(validarCPF(CPF_VALIDO_2)).toBe(true));
  it("aceita terceiro CPF válido",                      () => expect(validarCPF(CPF_VALIDO_3)).toBe(true));
  it("rejeita CPF com todos os dígitos iguais (111...)",() => expect(validarCPF("11111111111")).toBe(false));
  it("rejeita CPF com dígito verificador errado",       () => expect(validarCPF(CPF_INVALIDO)).toBe(false));
  it("rejeita CPF com menos de 11 dígitos",             () => expect(validarCPF(CPF_CURTO)).toBe(false));
  it("rejeita CPF com mais de 11 dígitos",              () => expect(validarCPF("123456789012")).toBe(false));
  it("rejeita string vazia",                            () => expect(validarCPF("")).toBe(false));
  it("rejeita CPF com letras",                          () => expect(validarCPF(CPF_LETRAS)).toBe(false));
});

// ══════════════════════════════════════════════════════════════════════════════
// SUITE 2 — Primeiro contato: coleta de nome — 5 testes
// ══════════════════════════════════════════════════════════════════════════════

describe("Agente v2 — Primeiro contato: coleta de nome", () => {
  let app: ReturnType<typeof criarApp>;

  beforeEach(() => {
    app = criarApp();
    vi.clearAllMocks();
    vi.mocked(getPatientSession).mockResolvedValue(sessaoNula());
  });

  it("pede o nome quando paciente envia texto curto ('oi')", async () => {
    // v2: textos com menos de 5 chars NÃO são aceitos como nome
    const res = await texto(app, FONE_1, "oi");
    expect(res.status).toBe(200);
    expect(res.text).toMatch(/nome completo/i);
    expect(upsertPatientSession).toHaveBeenCalledWith(
      FONE_1, expect.objectContaining({ sessionState: "awaiting_name" })
    );
  });

  it("pede o nome quando paciente envia mensagem vazia", async () => {
    const res = await texto(app, FONE_1, "");
    expect(res.status).toBe(200);
    expect(res.text).toMatch(/nome completo/i);
  });

  it("aceita nome com 5+ caracteres e avança para coleta de CPF", async () => {
    vi.mocked(getPatientSession).mockResolvedValue(sessaoAguardandoNome());
    const res = await texto(app, FONE_1, "João da Silva");
    expect(res.status).toBe(200);
    // v2: após nome, pede CPF
    expect(res.text).toMatch(/CPF|cpf|11 números|identifica/i);
    expect(upsertPatientSession).toHaveBeenCalledWith(
      FONE_1, expect.objectContaining({
        patientName: "João Da Silva",
        sessionState: "awaiting_cpf",
      })
    );
  });

  it("normaliza o nome: capitaliza cada palavra e remove espaços extras", async () => {
    vi.mocked(getPatientSession).mockResolvedValue(sessaoAguardandoNome());
    await texto(app, FONE_1, "  MARIA   APARECIDA  ");
    expect(upsertPatientSession).toHaveBeenCalledWith(
      FONE_1, expect.objectContaining({ patientName: "Maria Aparecida" })
    );
  });

  it("não aceita URL como nome", async () => {
    vi.mocked(getPatientSession).mockResolvedValue(sessaoAguardandoNome());
    const res = await texto(app, FONE_1, "https://malicious.com");
    expect(res.status).toBe(200);
    expect(res.text).toMatch(/nome completo/i);
    expect(upsertPatientSession).not.toHaveBeenCalledWith(
      FONE_1, expect.objectContaining({ sessionState: "awaiting_cpf" })
    );
  });
});

// ══════════════════════════════════════════════════════════════════════════════
// SUITE 3 — Coleta e validação do CPF — 7 testes (eram 5 TODO + 2 novos)
// ══════════════════════════════════════════════════════════════════════════════

describe("Agente v2 — Coleta e validação do CPF", () => {
  let app: ReturnType<typeof criarApp>;

  beforeEach(() => {
    app = criarApp();
    vi.clearAllMocks();
    vi.mocked(getPatientSession).mockResolvedValue(sessaoAguardandoCPF());
  });

  it("aceita CPF válido sem formatação e confirma cadastro", async () => {
    const res = await texto(app, FONE_1, CPF_VALIDO);
    expect(res.status).toBe(200);
    expect(res.text).toMatch(/cadastro|confirmado|exame|enviar/i);
    expect(upsertPatientSession).toHaveBeenCalledWith(
      FONE_1, expect.objectContaining({
        cpf: CPF_VALIDO,
        sessionState: "ready",
      })
    );
  });

  it("aceita CPF válido com formatação (pontos e traço) e normaliza para só dígitos", async () => {
    const res = await texto(app, FONE_1, CPF_FORMATADO);
    expect(res.status).toBe(200);
    expect(res.text).toMatch(/cadastro|confirmado|exame|enviar/i);
    // CPF deve ser armazenado sem pontuação
    expect(upsertPatientSession).toHaveBeenCalledWith(
      FONE_1, expect.objectContaining({ cpf: CPF_VALIDO })
    );
  });

  it("rejeita CPF com dígito verificador errado e pede reenvio", async () => {
    const res = await texto(app, FONE_1, CPF_INVALIDO);
    expect(res.status).toBe(200);
    expect(res.text).toMatch(/inválido|incorreto|novamente|11 números/i);
    // Estado não deve avançar
    expect(upsertPatientSession).not.toHaveBeenCalledWith(
      FONE_1, expect.objectContaining({ sessionState: "ready" })
    );
  });

  it("rejeita CPF com todos os dígitos iguais (000.000.000-00)", async () => {
    const res = await texto(app, FONE_1, "00000000000");
    expect(res.status).toBe(200);
    expect(res.text).toMatch(/inválido|incorreto|novamente/i);
  });

  it("rejeita CPF com menos de 11 dígitos", async () => {
    const res = await texto(app, FONE_1, CPF_CURTO);
    expect(res.status).toBe(200);
    expect(res.text).toMatch(/inválido|incorreto|11 números/i);
  });

  it("rejeita CPF com letras e pede reenvio", async () => {
    const res = await texto(app, FONE_1, "529.982.247-2A");
    expect(res.status).toBe(200);
    expect(res.text).toMatch(/inválido|incorreto|novamente/i);
  });

  it("permite até 3 tentativas de CPF antes de encerrar a sessão", async () => {
    // Primeira tentativa inválida
    let res = await texto(app, FONE_1, CPF_INVALIDO);
    expect(res.text).toMatch(/inválido|novamente/i);

    // Segunda tentativa inválida
    vi.mocked(getPatientSession).mockResolvedValue({
      ...sessaoAguardandoCPF(), cpfAttempts: 1
    } as any);
    res = await texto(app, FONE_1, "00000000000");
    expect(res.text).toMatch(/inválido|novamente/i);

    // Terceira tentativa inválida — encerrar sessão
    vi.mocked(getPatientSession).mockResolvedValue({
      ...sessaoAguardandoCPF(), cpfAttempts: 2
    } as any);
    res = await texto(app, FONE_1, "11111111111");
    expect(res.text).toMatch(/telefone|contato|consultório|encerrado/i);
  });
});

// ══════════════════════════════════════════════════════════════════════════════
// SUITE 4 — Paciente já cadastrado: reconhecimento e envio — 5 testes
// ══════════════════════════════════════════════════════════════════════════════

describe("Agente v2 — Paciente já cadastrado", () => {
  let app: ReturnType<typeof criarApp>;

  beforeEach(() => {
    app = criarApp();
    vi.clearAllMocks();
    vi.mocked(getPatientSession).mockResolvedValue(sessaoPronta());
  });

  it("reconhece o paciente pelo número e cumprimenta pelo nome", async () => {
    const res = await texto(app, FONE_1, "oi");
    expect(res.status).toBe(200);
    expect(res.text).toContain("João");
    // Não deve pedir nome nem CPF novamente
    expect(res.text).not.toMatch(/nome completo|CPF/i);
  });

  it("orienta sobre envio de arquivo quando paciente envia texto simples", async () => {
    const res = await texto(app, FONE_1, "quero enviar um exame");
    expect(res.status).toBe(200);
    expect(res.text).toMatch(/PDF|JPG|PNG|arquivo/i);
  });

  it("processa arquivo PDF válido, confirma recebimento e pergunta se há mais", async () => {
    const res = await arquivo(app, FONE_1, "application/pdf");
    expect(res.status).toBe(200);
    // Sem debounce: resposta imediata via TwiML com confirmação e pergunta "deseja mais?"
    expect(res.text).toMatch(/<Response\s*\/?>/i);
    expect(res.text).toMatch(/recebido|SIM|mais/i);
    // registerExam deve ter sido agendado (via setImmediate) — Opção C: sem download no webhook
    await new Promise((r) => setImmediate(r));
    expect(registerExam).toHaveBeenCalled();
  });

  it("processa arquivo JPG válido", async () => {
    const res = await arquivo(app, FONE_1, "image/jpeg");
    expect(res.status).toBe(200);
    // Sem debounce: resposta imediata via TwiML
    expect(res.text).toMatch(/<Response\s*\/?>/i);
    expect(res.text).toMatch(/recebido|SIM|mais/i);
  });

  it("processa arquivo PNG válido", async () => {
    const res = await arquivo(app, FONE_1, "image/png");
    expect(res.status).toBe(200);
    // Sem debounce: resposta imediata via TwiML
    expect(res.text).toMatch(/<Response\s*\/?>/i);
    expect(res.text).toMatch(/recebido|SIM|mais/i);
  });
});

// ══════════════════════════════════════════════════════════════════════════════
// SUITE 5 — Validação de arquivo ANTES de responder — 4 testes (eram TODO)
// ══════════════════════════════════════════════════════════════════════════════

describe("Agente v2 — Validação de arquivo (síncrona, antes de responder)", () => {
  let app: ReturnType<typeof criarApp>;

  beforeEach(() => {
    app = criarApp();
    vi.clearAllMocks();
    vi.mocked(getPatientSession).mockResolvedValue(sessaoPronta());
  });

  it("rejeita arquivo Word (.docx) com mensagem de formato inválido", async () => {
    const res = await arquivo(
      app, FONE_1,
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    );
    expect(res.status).toBe(200);
    expect(res.text).toMatch(/formato|aceito|PDF|JPG|PNG/i);
    // Não deve chamar registerExam para arquivo inválido
    expect(registerExam).not.toHaveBeenCalled();
  });

  it("rejeita arquivo de vídeo com mensagem de formato inválido", async () => {
    const res = await arquivo(app, FONE_1, "video/mp4");
    expect(res.status).toBe(200);
    expect(res.text).toMatch(/formato|aceito|PDF|JPG|PNG/i);
    expect(registerExam).not.toHaveBeenCalled();
  });

  it("rejeita arquivo maior que 10 MB com mensagem de tamanho", async () => {
    const res = await arquivo(app, FONE_1, "application/pdf", 11 * 1024 * 1024);
    expect(res.status).toBe(200);
    expect(res.text).toMatch(/grande|limite|10 MB|comprima/i);
    expect(registerExam).not.toHaveBeenCalled();
  });

  it("aceita arquivo PDF exatamente no limite de 10 MB", async () => {
    const res = await arquivo(app, FONE_1, "application/pdf", 10 * 1024 * 1024);
    expect(res.status).toBe(200);
    // Sem debounce: resposta imediata via TwiML
    expect(res.text).toMatch(/<Response\s*\/?>/i);
    expect(res.text).toMatch(/recebido|SIM|mais/i);
  });
});

// ══════════════════════════════════════════════════════════════════════════════
// SUITE 6 — Gestão de sessão: múltiplos arquivos — 6 testes (eram TODO)
// ══════════════════════════════════════════════════════════════════════════════

describe("Agente v2 — Gestão de sessão: múltiplos arquivos", () => {
  let app: ReturnType<typeof criarApp>;

  beforeEach(() => {
    app = criarApp();
    vi.clearAllMocks();
  });

  it("responde 'pode enviar o próximo' quando paciente responde SIM", async () => {
    vi.mocked(getPatientSession).mockResolvedValue(sessaoAguardandoMais(1));
    const res = await texto(app, FONE_1, "SIM");
    expect(res.status).toBe(200);
    expect(res.text).toMatch(/próximo|enviar|arquivo/i);
    // Ao responder SIM, o estado permanece waiting_more — não é necessário chamar upsert
    // (o estado só muda quando o paciente responde NÃO ou envia novo arquivo)
  });

  it("encerra sessão e notifica médico quando paciente responde NÃO", async () => {
    vi.mocked(getPatientSession).mockResolvedValue(sessaoAguardandoMais(2));
    const res = await texto(app, FONE_1, "NÃO");
    expect(res.status).toBe(200);
    expect(res.text).toMatch(/encaminhado|Dr\. Leonardo|aguarde/i);
    // Sessão volta ao estado ready com contador zerado
    expect(upsertPatientSession).toHaveBeenCalledWith(
      FONE_1, expect.objectContaining({ sessionState: "ready", examsInSession: 0 })
    );
  });

  it("aceita variações de NÃO: 'não', 'nao', 'NAO', 'Não', 'n'", async () => {
    for (const resposta of ["não", "nao", "NAO", "Não", "n"]) {
      vi.clearAllMocks();
      vi.mocked(getPatientSession).mockResolvedValue(sessaoAguardandoMais(1));
      const res = await texto(app, FONE_1, resposta);
      expect(res.status).toBe(200);
      expect(res.text).toMatch(/encaminhado|Dr\. Leonardo|aguarde/i);
    }
  });

  it("aceita variações de SIM: 'sim', 'SIM', 'Sim', 's'", async () => {
    for (const resposta of ["sim", "SIM", "Sim", "s"]) {
      vi.clearAllMocks();
      vi.mocked(getPatientSession).mockResolvedValue(sessaoAguardandoMais(1));
      const res = await texto(app, FONE_1, resposta);
      expect(res.status).toBe(200);
      expect(res.text).toMatch(/próximo|enviar|arquivo/i);
    }
  });

  it("processa novo arquivo enviado diretamente sem responder SIM e incrementa contador", async () => {
    vi.mocked(getPatientSession).mockResolvedValue(sessaoAguardandoMais(1));
    const res = await arquivo(app, FONE_1, "application/pdf");
    expect(res.status).toBe(200);
    // Sem debounce: resposta imediata via TwiML com confirmação
    expect(res.text).toMatch(/<Response\s*\/?>/i);
    expect(res.text).toMatch(/recebido|SIM|mais/i);
    // Aguardar setImmediate para que o processamento em background seja iniciado
    await new Promise((r) => setImmediate(r));
    // registerExam deve ter sido chamado (Opção C: sem download no webhook)
    expect(registerExam).toHaveBeenCalled();
  });

  it("encerra sessão automaticamente após timeout de 30 minutos", async () => {
    // Simula sessão expirada: updatedAt há mais de 30 minutos
    const trintaMinutosAtras = new Date(Date.now() - 31 * 60 * 1000);
    vi.mocked(getPatientSession).mockResolvedValue({
      ...sessaoAguardandoMais(1),
      updatedAt: trintaMinutosAtras,
    } as any);

    // Qualquer mensagem deve detectar o timeout e encerrar a sessão
    const res = await texto(app, FONE_1, "ainda estou aqui");
    expect(res.status).toBe(200);
    // Sessão expirada: notifica que os exames foram encaminhados e reseta
    expect(res.text).toMatch(/encaminhado|Dr\. Leonardo|aguarde|expirou/i);
    expect(upsertPatientSession).toHaveBeenCalledWith(
      FONE_1, expect.objectContaining({ sessionState: "ready", examsInSession: 0 })
    );
  });
});

// ══════════════════════════════════════════════════════════════════════════════
// SUITE 7 — Isolamento entre pacientes — 2 testes
// ══════════════════════════════════════════════════════════════════════════════

describe("Agente v2 — Isolamento entre pacientes", () => {
  let app: ReturnType<typeof criarApp>;

  beforeEach(() => {
    app = criarApp();
    vi.clearAllMocks();
  });

  it("trata dois números diferentes como sessões completamente independentes", async () => {
    vi.mocked(getPatientSession)
      .mockResolvedValueOnce(sessaoPronta("João Da Silva"))   // FONE_1: cadastrado
      .mockResolvedValueOnce(sessaoNula());                   // FONE_2: primeiro contato

    const res1 = await texto(app, FONE_1, "oi");
    const res2 = await texto(app, FONE_2, "oi");

    // FONE_1: reconhecido pelo nome, não pede cadastro
    expect(res1.text).toContain("João");
    expect(res1.text).not.toMatch(/nome completo/i);

    // FONE_2: primeiro contato, pede nome (v2: "oi" não é aceito como nome)
    expect(res2.text).toMatch(/nome completo/i);
  });

  it("CPF de um paciente não vaza para sessão de outro paciente", async () => {
    vi.mocked(getPatientSession)
      .mockResolvedValueOnce(sessaoAguardandoCPF("Maria Souza"))  // FONE_1: aguardando CPF
      .mockResolvedValueOnce(sessaoAguardandoCPF("Pedro Lima"));  // FONE_2: aguardando CPF

    // FONE_1 envia CPF válido
    await texto(app, FONE_1, CPF_VALIDO);
    // FONE_2 envia CPF inválido
    const res2 = await texto(app, FONE_2, CPF_INVALIDO);

    // FONE_2 deve receber mensagem de CPF inválido, não de cadastro confirmado
    expect(res2.text).toMatch(/inválido|incorreto|novamente/i);
    expect(res2.text).not.toMatch(/cadastro|confirmado/i);
  });
});

/// ══════════════════════════════════════════════════════════════════════════════
// SUITE 8 — Health check do webhook — 1 teste
// ══════════════════════════════════════════════════════════════════════════════
describe("Webhook — Health check", () => {
  it("responde 200 com status ok no GET /api/webhook/twilio", async () => {
    const app = criarApp();
    const res = await request(app).get("/api/webhook/twilio");
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      status: "ok",
      service: expect.stringContaining("Portal Seguro"),
    });
  });
});
// ══════════════════════════════════════════════════════════════════════════════
// SUITE 9 — Mensagem pré-preenchida do QR Code — 3 testes
// ══════════════════════════════════════════════════════════════════════════════
import { isQrCodeMessage } from "./webhookTwilio";

describe("Agente v2 — Fix mensagem pré-preenchida do QR Code", () => {
  let app: ReturnType<typeof criarApp>;
  beforeEach(() => {
    app = criarApp();
    vi.clearAllMocks();
  });

  it("isQrCodeMessage detecta a mensagem exata do QR Code (case-insensitive)", () => {
    expect(isQrCodeMessage("Siga as instruções para enviar seus exames para o Dr. Zacher de maneira segura")).toBe(true);
    expect(isQrCodeMessage("siga as instrucoes para enviar seus exames para o dr. zacher de maneira segura")).toBe(true);
    expect(isQrCodeMessage("SIGA AS INSTRUÇÕES PARA ENVIAR SEUS EXAMES PARA O DR. ZACHER DE MANEIRA SEGURA")).toBe(true);
  });

  it("isQrCodeMessage não bloqueia nomes válidos", () => {
    expect(isQrCodeMessage("João Da Silva")).toBe(false);
    expect(isQrCodeMessage("Maria Aparecida Souza")).toBe(false);
    expect(isQrCodeMessage("Carlos Eduardo Lima")).toBe(false);
  });

  it("agente pede nome quando recebe mensagem do QR Code como primeiro contato", async () => {
    vi.mocked(getPatientSession).mockResolvedValue(sessaoNula());
    const res = await texto(app, FONE_1, "Siga as instruções para enviar seus exames para o Dr. Zacher de maneira segura");
    expect(res.status).toBe(200);
    expect(res.text).toMatch(/nome completo/i);
    // Não deve ter avançado para coleta de CPF
    expect(res.text).not.toMatch(/CPF/i);
  });
});
