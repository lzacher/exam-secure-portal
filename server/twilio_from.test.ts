import { describe, it, expect } from "vitest";

describe("TWILIO_WHATSAPP_FROM configuration", () => {
  it("should be set to production number (not sandbox)", () => {
    const from = process.env.TWILIO_WHATSAPP_FROM;
    expect(from).toBeDefined();
    expect(from).not.toBe("");
    // Não deve ser o número sandbox
    expect(from).not.toContain("14155238886");
    // Deve ser o número de produção brasileiro (formato correto: 555199646586)
    expect(from).toContain("555199646586");
  });

  it("should have whatsapp: prefix", () => {
    const from = process.env.TWILIO_WHATSAPP_FROM;
    expect(from?.startsWith("whatsapp:")).toBe(true);
  });

  it("should NOT have extra digit (5551999... is wrong, 555199... is correct)", () => {
    const from = process.env.TWILIO_WHATSAPP_FROM;
    // O número errado tinha 5551999646586 (13 dígitos após +)
    // O número correto é 555199646586 (12 dígitos após +)
    expect(from).not.toContain("5551999646586");
    expect(from).toContain("555199646586");
  });
});
