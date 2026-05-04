#!/usr/bin/env node
/**
 * Script de setup inicial para criar o usuário admin na VPS.
 * 
 * Uso:
 *   node scripts/setup-admin.mjs
 * 
 * Variáveis de ambiente necessárias:
 *   DATABASE_URL=mysql://user:pass@host:3306/dbname
 *   ADMIN_EMAIL=admin@exemplo.com
 *   ADMIN_PASSWORD=suaSenhaSegura
 *   ADMIN_NAME=Dr. Nome Sobrenome
 */

import { createConnection } from "mysql2/promise";
import { createHash, randomBytes } from "crypto";

// Bcrypt puro em JS (sem dependências nativas)
// Usamos a implementação do bcryptjs
const { hash: bcryptHash } = await import("bcryptjs");

const DATABASE_URL = process.env.DATABASE_URL;
const ADMIN_EMAIL = process.env.ADMIN_EMAIL;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;
const ADMIN_NAME = process.env.ADMIN_NAME || "Administrador";

if (!DATABASE_URL) {
  console.error("❌ DATABASE_URL não configurado.");
  process.exit(1);
}
if (!ADMIN_EMAIL) {
  console.error("❌ ADMIN_EMAIL não configurado.");
  process.exit(1);
}
if (!ADMIN_PASSWORD) {
  console.error("❌ ADMIN_PASSWORD não configurado.");
  process.exit(1);
}
if (ADMIN_PASSWORD.length < 8) {
  console.error("❌ ADMIN_PASSWORD deve ter pelo menos 8 caracteres.");
  process.exit(1);
}

console.log(`\n🔧 Configurando usuário admin...`);
console.log(`   Email: ${ADMIN_EMAIL}`);
console.log(`   Nome: ${ADMIN_NAME}`);

// Gerar openId único para o usuário local
const openId = `local_${randomBytes(16).toString("hex")}`;

// Hash da senha com bcrypt
console.log("\n⏳ Gerando hash da senha (bcrypt rounds=12)...");
const passwordHash = await bcryptHash(ADMIN_PASSWORD, 12);
console.log("✅ Hash gerado.");

// Conectar ao banco
let conn;
try {
  conn = await createConnection(DATABASE_URL);
  console.log("\n✅ Conectado ao banco de dados.");
} catch (err) {
  console.error("❌ Falha ao conectar ao banco:", err.message);
  process.exit(1);
}

try {
  // Verificar se já existe um usuário com este email
  const [existing] = await conn.execute(
    "SELECT id, email, role FROM users WHERE email = ?",
    [ADMIN_EMAIL.toLowerCase().trim()]
  );

  if (existing.length > 0) {
    const user = existing[0];
    console.log(`\n⚠️  Usuário com email ${ADMIN_EMAIL} já existe (id=${user.id}, role=${user.role}).`);
    
    // Atualizar senha e garantir role=admin
    await conn.execute(
      "UPDATE users SET passwordHash = ?, role = 'admin', name = ?, updatedAt = NOW() WHERE email = ?",
      [passwordHash, ADMIN_NAME, ADMIN_EMAIL.toLowerCase().trim()]
    );
    console.log("✅ Senha atualizada e role garantida como 'admin'.");
  } else {
    // Criar novo usuário admin
    await conn.execute(
      `INSERT INTO users (openId, name, email, loginMethod, passwordHash, role, createdAt, updatedAt, lastSignedIn)
       VALUES (?, ?, ?, 'local', ?, 'admin', NOW(), NOW(), NOW())`,
      [openId, ADMIN_NAME, ADMIN_EMAIL.toLowerCase().trim(), passwordHash]
    );
    console.log(`\n✅ Usuário admin criado com sucesso!`);
    console.log(`   openId: ${openId}`);
  }

  console.log(`\n🎉 Setup concluído! Acesse o portal em https://srv1633059.hstgr.cloud/login`);
  console.log(`   Email: ${ADMIN_EMAIL}`);
  console.log(`   Senha: (a que você configurou)\n`);
} catch (err) {
  console.error("❌ Erro ao criar usuário:", err.message);
  process.exit(1);
} finally {
  await conn.end();
}
