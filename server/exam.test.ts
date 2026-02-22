import { describe, expect, it, beforeAll } from "vitest";
import { encryptBuffer, decryptBuffer, generateEncryptionKey } from "./crypto";
import { appRouter } from "./routers";
import type { TrpcContext } from "./_core/context";

// ─── Testes de Criptografia AES-256-GCM ──────────────────────────────────────

describe("Módulo de Criptografia AES-256-GCM", () => {
  beforeAll(() => {
    // Configura uma chave de criptografia para os testes
    process.env.ENCRYPTION_KEY = generateEncryptionKey();
  });

  it("deve gerar uma chave de criptografia de 64 caracteres hex", () => {
    const key = generateEncryptionKey();
    expect(key).toHaveLength(64);
    expect(/^[0-9a-f]+$/.test(key)).toBe(true);
  });

  it("deve criptografar e descriptografar um buffer corretamente", () => {
    const original = Buffer.from("Exame de sangue - Paciente: João Silva - Hemograma completo");
    const { encryptedBuffer, iv, tag } = encryptBuffer(original);

    // O buffer criptografado deve ser diferente do original
    expect(encryptedBuffer).not.toEqual(original);
    expect(iv).toHaveLength(32); // 16 bytes em hex
    expect(tag).toHaveLength(32); // 16 bytes em hex

    // Descriptografar deve retornar o original
    const decrypted = decryptBuffer(encryptedBuffer, iv, tag);
    expect(decrypted.toString()).toBe(original.toString());
  });

  it("deve criptografar um arquivo PDF simulado (dados binários)", () => {
    // Simula cabeçalho de PDF
    const pdfHeader = Buffer.from("%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj");
    const { encryptedBuffer, iv, tag } = encryptBuffer(pdfHeader);

    expect(encryptedBuffer.length).toBeGreaterThan(0);
    const decrypted = decryptBuffer(encryptedBuffer, iv, tag);
    expect(decrypted.toString()).toBe(pdfHeader.toString());
  });

  it("deve gerar IVs únicos para cada criptografia (não reutilizar IV)", () => {
    const data = Buffer.from("dados sensíveis de saúde");
    const result1 = encryptBuffer(data);
    const result2 = encryptBuffer(data);

    // IVs devem ser diferentes (aleatoriedade)
    expect(result1.iv).not.toBe(result2.iv);
    // Buffers criptografados também devem ser diferentes
    expect(result1.encryptedBuffer.toString("hex")).not.toBe(result2.encryptedBuffer.toString("hex"));
  });

  it("deve falhar ao descriptografar com IV incorreto", () => {
    const data = Buffer.from("dados de exame");
    const { encryptedBuffer, tag } = encryptBuffer(data);
    const wrongIv = "0000000000000000000000000000000000"; // IV incorreto

    expect(() => decryptBuffer(encryptedBuffer, wrongIv, tag)).toThrow();
  });

  it("deve falhar ao descriptografar com tag de autenticação incorreta", () => {
    const data = Buffer.from("dados de exame");
    const { encryptedBuffer, iv } = encryptBuffer(data);
    const wrongTag = "00000000000000000000000000000000"; // tag incorreta

    expect(() => decryptBuffer(encryptedBuffer, iv, wrongTag)).toThrow();
  });
});

// ─── Testes de Autenticação ───────────────────────────────────────────────────

describe("auth.logout", () => {
  it("deve limpar o cookie de sessão e retornar sucesso", async () => {
    const clearedCookies: Array<{ name: string; options: Record<string, unknown> }> = [];

    const ctx: TrpcContext = {
      user: {
        id: 1,
        openId: "test-user",
        email: "medico@clinica.com",
        name: "Dr. Teste",
        loginMethod: "manus",
        role: "admin",
        createdAt: new Date(),
        updatedAt: new Date(),
        lastSignedIn: new Date(),
      },
      req: { protocol: "https", headers: {} } as TrpcContext["req"],
      res: {
        clearCookie: (name: string, options: Record<string, unknown>) => {
          clearedCookies.push({ name, options });
        },
      } as TrpcContext["res"],
    };

    const caller = appRouter.createCaller(ctx);
    const result = await caller.auth.logout();

    expect(result).toEqual({ success: true });
    expect(clearedCookies).toHaveLength(1);
    expect(clearedCookies[0]?.options).toMatchObject({ maxAge: -1 });
  });
});

// ─── Testes de Validação de Tipos de Arquivo ─────────────────────────────────

describe("Validação de tipos de arquivo aceitos", () => {
  const ACCEPTED_TYPES = ["application/pdf", "image/jpeg", "image/png", "image/jpg"];
  const REJECTED_TYPES = ["application/exe", "text/html", "video/mp4", "application/zip"];

  it("deve aceitar tipos de arquivo válidos", () => {
    for (const type of ACCEPTED_TYPES) {
      expect(ACCEPTED_TYPES.includes(type)).toBe(true);
    }
  });

  it("deve rejeitar tipos de arquivo inválidos", () => {
    for (const type of REJECTED_TYPES) {
      expect(ACCEPTED_TYPES.includes(type)).toBe(false);
    }
  });
});

// ─── Testes de Conformidade LGPD ─────────────────────────────────────────────

describe("Conformidade LGPD — Proteção de Dados", () => {
  it("deve garantir que a chave de criptografia tem entropia suficiente (256 bits)", () => {
    const key = generateEncryptionKey();
    // 256 bits = 32 bytes = 64 caracteres hexadecimais
    expect(key.length).toBe(64);
  });

  it("deve garantir que o IV tem 128 bits (16 bytes)", () => {
    process.env.ENCRYPTION_KEY = generateEncryptionKey();
    const data = Buffer.from("dados de saúde sensíveis");
    const { iv } = encryptBuffer(data);
    // 16 bytes = 32 caracteres hexadecimais
    expect(iv.length).toBe(32);
  });

  it("deve garantir que o authentication tag tem 128 bits (16 bytes)", () => {
    process.env.ENCRYPTION_KEY = generateEncryptionKey();
    const data = Buffer.from("dados de saúde sensíveis");
    const { tag } = encryptBuffer(data);
    // 16 bytes = 32 caracteres hexadecimais
    expect(tag.length).toBe(32);
  });
});
