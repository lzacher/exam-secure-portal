import { describe, it, expect } from "vitest";

describe("TWILIO_WHATSAPP_FROM configuration", () => {
  it("should be set to production number (not sandbox)", () => {
    const from = process.env.TWILIO_WHATSAPP_FROM;
    expect(from).toBeDefined();
    expect(from).not.toBe("");
    // Não deve ser o número sandbox
    expect(from).not.toContain("14155238886");
    // Deve ser o número de produção brasileiro
    expect(from).toContain("5551999646586");
  });

  it("should have whatsapp: prefix", () => {
    const from = process.env.TWILIO_WHATSAPP_FROM;
    expect(from?.startsWith("whatsapp:")).toBe(true);
  });
});
