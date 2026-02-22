/**
 * Módulo de criptografia AES-256-GCM para proteção de dados sensíveis de saúde.
 * Conformidade com LGPD — Art. 46: medidas técnicas de segurança.
 *
 * AES-256-GCM oferece:
 * - Confidencialidade (cifra simétrica de 256 bits)
 * - Integridade (authentication tag de 128 bits)
 * - Autenticidade (authenticated encryption)
 */

import crypto from "crypto";

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 16; // 128 bits
const TAG_LENGTH = 16; // 128 bits
const KEY_LENGTH = 32; // 256 bits

/**
 * Deriva uma chave AES-256 a partir da variável de ambiente ENCRYPTION_KEY.
 * Usa PBKDF2 com SHA-256 para garantir que a chave tenha exatamente 32 bytes.
 */
function getEncryptionKey(): Buffer {
  const rawKey = process.env.ENCRYPTION_KEY;
  if (!rawKey) {
    throw new Error(
      "[Crypto] ENCRYPTION_KEY não configurada. Configure a variável de ambiente."
    );
  }
  // Deriva 32 bytes a partir da chave bruta usando PBKDF2
  return crypto.pbkdf2Sync(rawKey, "exam-secure-portal-salt", 100_000, KEY_LENGTH, "sha256");
}

export interface EncryptionResult {
  encryptedBuffer: Buffer;
  iv: string; // hex
  tag: string; // hex
}

/**
 * Criptografa um buffer usando AES-256-GCM.
 * @param plainBuffer - Dados originais do arquivo
 * @returns Buffer criptografado + IV + authentication tag
 */
export function encryptBuffer(plainBuffer: Buffer): EncryptionResult {
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(IV_LENGTH);

  const cipher = crypto.createCipheriv(ALGORITHM, key, iv, {
    authTagLength: TAG_LENGTH,
  });

  const encrypted = Buffer.concat([
    cipher.update(plainBuffer),
    cipher.final(),
  ]);

  const tag = cipher.getAuthTag();

  return {
    encryptedBuffer: encrypted,
    iv: iv.toString("hex"),
    tag: tag.toString("hex"),
  };
}

/**
 * Descriptografa um buffer usando AES-256-GCM.
 * @param encryptedBuffer - Dados criptografados
 * @param ivHex - IV em hexadecimal
 * @param tagHex - Authentication tag em hexadecimal
 * @returns Buffer original descriptografado
 */
export function decryptBuffer(
  encryptedBuffer: Buffer,
  ivHex: string,
  tagHex: string
): Buffer {
  const key = getEncryptionKey();
  const iv = Buffer.from(ivHex, "hex");
  const tag = Buffer.from(tagHex, "hex");

  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv, {
    authTagLength: TAG_LENGTH,
  });

  decipher.setAuthTag(tag);

  return Buffer.concat([
    decipher.update(encryptedBuffer),
    decipher.final(),
  ]);
}

/**
 * Gera uma chave de criptografia aleatória de 256 bits (para setup inicial).
 * Use apenas para gerar a ENCRYPTION_KEY nas configurações.
 */
export function generateEncryptionKey(): string {
  return crypto.randomBytes(KEY_LENGTH).toString("hex");
}
