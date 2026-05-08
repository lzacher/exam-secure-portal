import { and, desc, eq, isNull, isNotNull, lt, sql, count } from "drizzle-orm";
import { drizzle } from "drizzle-orm/mysql2";
import {
  InsertUser,
  aiConversationLogs,
  auditLogs,
  doctorConfigs,
  exams,
  patientSessions,
  users,
  type AiConversationLog,
  type InsertAiConversationLog,
  type InsertAuditLog,
  type InsertDoctorConfig,
  type InsertExam,
} from "../drizzle/schema";
import { ENV } from "./_core/env";

let _db: ReturnType<typeof drizzle> | null = null;

export async function getDb() {
  if (!_db && process.env.DATABASE_URL) {
    try {
      _db = drizzle(process.env.DATABASE_URL);
    } catch (error) {
      console.warn("[Database] Failed to connect:", error);
      _db = null;
    }
  }
  return _db;
}

// ─── Users ───────────────────────────────────────────────────────────────────

export async function upsertUser(user: InsertUser): Promise<void> {
  if (!user.openId) throw new Error("User openId is required for upsert");
  const db = await getDb();
  if (!db) return;

  const values: InsertUser = { openId: user.openId };
  const updateSet: Record<string, unknown> = {};

  const textFields = ["name", "email", "loginMethod"] as const;
  for (const field of textFields) {
    const value = user[field];
    if (value === undefined) continue;
    const normalized = value ?? null;
    values[field] = normalized;
    updateSet[field] = normalized;
  }

  if (user.lastSignedIn !== undefined) {
    values.lastSignedIn = user.lastSignedIn;
    updateSet.lastSignedIn = user.lastSignedIn;
  }
  if (user.role !== undefined) {
    values.role = user.role;
    updateSet.role = user.role;
  } else if (user.openId === ENV.ownerOpenId) {
    values.role = "admin";
    updateSet.role = "admin";
  }

  if (!values.lastSignedIn) values.lastSignedIn = new Date();
  if (Object.keys(updateSet).length === 0) updateSet.lastSignedIn = new Date();

  await db.insert(users).values(values).onDuplicateKeyUpdate({ set: updateSet });
}

export async function getUserByOpenId(openId: string) {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db.select().from(users).where(eq(users.openId, openId)).limit(1);
  return result[0];
}

export async function getUserByEmail(email: string) {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db.select().from(users).where(eq(users.email, email)).limit(1);
  return result[0];
}

// ─── Exams ────────────────────────────────────────────────────────────────────

export async function createExam(data: InsertExam) {
  const db = await getDb();
  if (!db) throw new Error("DB unavailable");
  const [result] = await db.insert(exams).values(data);
  return (result as any).insertId as number;
}

export async function updateExam(id: number, data: Partial<InsertExam>) {
  const db = await getDb();
  if (!db) throw new Error("DB unavailable");
  await db.update(exams).set(data).where(eq(exams.id, id));
}

export async function getExamById(id: number) {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db.select().from(exams).where(eq(exams.id, id)).limit(1);
  return result[0];
}

export async function listExams(limit = 50, offset = 0) {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(exams).orderBy(desc(exams.createdAt)).limit(limit).offset(offset);
}

export async function countExams() {
  const db = await getDb();
  if (!db) return 0;
  const result = await db.select({ count: sql<number>`count(*)` }).from(exams);
  return result[0]?.count ?? 0;
}

export async function getExamStats() {
  const db = await getDb();
  if (!db) return { total: 0, received: 0, encrypted: 0, sent: 0, error: 0 };
  const rows = await db
    .select({ status: exams.status, count: sql<number>`count(*)` })
    .from(exams)
    .groupBy(exams.status);
  const stats = { total: 0, received: 0, encrypted: 0, sent: 0, error: 0 };
  for (const row of rows) {
    const count = Number(row.count);
    stats.total += count;
    if (row.status === "received") stats.received = count;
    if (row.status === "encrypted") stats.encrypted = count;
    if (row.status === "sent") stats.sent = count;
    if (row.status === "error") stats.error = count;
  }
  return stats;
}

// ─── Doctor Config ────────────────────────────────────────────────────────────

export async function getDoctorConfig() {
  const db = await getDb();
  if (!db) return null;
  const result = await db.select().from(doctorConfigs).limit(1);
  return result[0] ?? null;
}

export async function upsertDoctorConfig(data: Omit<InsertDoctorConfig, "id">) {
  const db = await getDb();
  if (!db) throw new Error("DB unavailable");
  const existing = await getDoctorConfig();
  if (existing) {
    await db.update(doctorConfigs).set(data).where(eq(doctorConfigs.id, existing.id));
    return existing.id;
  } else {
    const [result] = await db.insert(doctorConfigs).values(data);
    return (result as any).insertId as number;
  }
}

// ─── Audit Logs ───────────────────────────────────────────────────────────────

export async function createAuditLog(data: InsertAuditLog) {
  const db = await getDb();
  if (!db) return;
  await db.insert(auditLogs).values(data);
}

export async function listAuditLogs(limit = 100, offset = 0) {
  const db = await getDb();
  if (!db) return [];
  return db
    .select()
    .from(auditLogs)
    .orderBy(desc(auditLogs.createdAt))
    .limit(limit)
    .offset(offset);
}

export async function countAuditLogs() {
  const db = await getDb();
  if (!db) return 0;
  const result = await db.select({ count: sql<number>`count(*)` }).from(auditLogs);
  return result[0]?.count ?? 0;
}

// ─── Patient Sessions ─────────────────────────────────────────────────────────

/**
 * Retorna a sessão do paciente pelo telefone, ou null se não existir.
 */
export async function getPatientSession(phone: string) {
  const db = await getDb();
  if (!db) return null;
  const result = await db.select().from(patientSessions).where(eq(patientSessions.phone, phone)).limit(1);
  return result[0] ?? null;
}

/**
 * Cria ou atualiza a sessão do paciente.
 * Aceita todos os campos do agente v2: sessionState, cpf, cpfAttempts, examsInSession.
 */
export async function upsertPatientSession(
  phone: string,
  data: Partial<{
    patientName: string | null;
    state: "new" | "named";
    sessionState: string;
    cpf: string | null;
    cpfAttempts: number;
    examsInSession: number;
  }>
) {
  const db = await getDb();
  if (!db) return;
  const existing = await getPatientSession(phone);
  if (existing) {
    await db.update(patientSessions).set(data as any).where(eq(patientSessions.phone, phone));
  } else {
    await db.insert(patientSessions).values({ phone, ...(data as any) });
  }
}

/**
 * Atualiza o patientName de todos os exames de um telefone que ainda não têm nome.
 */
export async function updateExamsPatientName(phone: string, patientName: string) {
  const db = await getDb();
  if (!db) return;
  await db.update(exams).set({ patientName }).where(eq(exams.patientPhone, phone));
}

/**
 * Retorna o CPF de um paciente pelo telefone (da tabela patient_sessions).
 */
export async function getPatientCpf(phone: string): Promise<string | null> {
  const db = await getDb();
  if (!db) return null;
  const result = await db
    .select({ cpf: patientSessions.cpf })
    .from(patientSessions)
    .where(eq(patientSessions.phone, phone))
    .limit(1);
  return result[0]?.cpf ?? null;
}

/**
 * Lista pacientes agrupados por telefone, com nome, CPF, total de exames e data do último exame.
 * Retorna apenas pacientes que enviaram pelo menos 1 exame.
 */
export async function listPatients() {
  const db = await getDb();
  if (!db) return [];
  // Join exams com patient_sessions para trazer nome, CPF e estatísticas
  const rows = await db
    .select({
      phone: exams.patientPhone,
      patientName: exams.patientName,
      cpf: patientSessions.cpf,
      totalExams: sql<number>`count(${exams.id})`,
      lastExamAt: sql<Date>`max(${exams.createdAt})`,
      pendingExams: sql<number>`sum(case when ${exams.clinicalStatus} != 'completed' then 1 else 0 end)`,
    })
    .from(exams)
    .leftJoin(patientSessions, eq(exams.patientPhone, patientSessions.phone))
    .groupBy(exams.patientPhone, exams.patientName, patientSessions.cpf)
    .orderBy(desc(sql`max(${exams.createdAt})`));
  return rows;
}

/**
 * Lista todos os exames de um paciente específico pelo telefone.
 */
export async function listExamsByPhone(phone: string, limit = 50, offset = 0) {
  const db = await getDb();
  if (!db) return [];
  return db
    .select()
    .from(exams)
    .where(eq(exams.patientPhone, phone))
    .orderBy(desc(exams.createdAt))
    .limit(limit)
    .offset(offset);
}

/**
 * Conta o total de exames de um paciente pelo telefone.
 */
export async function countExamsByPhone(phone: string): Promise<number> {
  const db = await getDb();
  if (!db) return 0;
  const result = await db
    .select({ count: sql<number>`count(*)` })
    .from(exams)
    .where(eq(exams.patientPhone, phone));
  return Number(result[0]?.count ?? 0);
}

/**
 * Executa a deleção híbrida de um exame:
 * - Remove o arquivo do S3
 * - Limpa os campos de criptografia e s3Key no banco
 * - Registra deletedAt e deleteReason
 * Os metadados de auditoria (nome, telefone, status, resposta) são preservados.
 */
export async function deleteExamFile(
  examId: number,
  reason: "manual" | "auto_cleanup",
  performedBy?: string
): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("DB unavailable");

  const exam = await getExamById(examId);
  if (!exam) throw new Error("Exame não encontrado");
  if (!exam.s3Key) return; // arquivo já deletado

  // Deletar do S3
  try {
    const { storageDelete } = await import("./storage");
    await storageDelete(exam.s3Key);
  } catch (err) {
    console.warn(`[deleteExamFile] Falha ao deletar S3 key ${exam.s3Key}:`, err);
  }

  // Limpar campos sensíveis no banco
  await db.update(exams).set({
    s3Key: null,
    encryptionIv: null,
    encryptionTag: null,
    deletedAt: new Date(),
    deleteReason: reason,
  } as any).where(eq(exams.id, examId));

  await createAuditLog({
    examId,
    action: "exam_status_changed" as any,
    description: `Arquivo do exame removido (${reason}). Metadados de auditoria preservados.`,
    performedBy,
  });
}

/**
 * Lista exames concluídos com arquivo ainda disponível e mais antigos que N dias.
 * Usado pelo cron de limpeza automática.
 */
export async function listExamsForCleanup(olderThanDays: number) {
  const db = await getDb();
  if (!db) return [];
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - olderThanDays);
  return db
    .select({ id: exams.id, patientPhone: exams.patientPhone })
    .from(exams)
    .where(
      and(
        eq(exams.clinicalStatus, "completed"),
        isNull(exams.deletedAt),
        lt(exams.updatedAt, cutoff)
      )
    );
}

/**
 * Lista exames recebidos via WhatsApp (status=received) que ainda não foram
 * baixados do Twilio (s3Key=null, twilioMediaUrl preenchida) e foram criados
 * há mais de N minutos. Usado pelo cron de download automático.
 */
export async function listPendingDownloadExams(olderThanMinutes: number) {
  const db = await getDb();
  if (!db) return [];
  // Usa NOW() do banco para evitar discrepância de timezone entre Node e MySQL
  return db
    .select()
    .from(exams)
    .where(
      and(
        eq(exams.status, "received"),
        isNull(exams.s3Key),
        isNotNull(exams.twilioMediaUrl),
        sql`${exams.createdAt} < NOW() - INTERVAL ${sql.raw(String(olderThanMinutes))} MINUTE`
      )
    );
}

/**
 * Exclui um contato (patient_session) e todos os seus exames (incluindo arquivos S3).
 * Após a exclusão, se o paciente entrar em contato novamente, será tratado como
 * primeiro contato e deverá fornecer nome e CPF novamente.
 *
 * @returns Número de exames excluídos
 */
export async function deletePatient(phone: string, performedBy?: string): Promise<number> {
  const db = await getDb();
  if (!db) throw new Error("DB unavailable");

  // Buscar todos os exames do paciente que ainda têm arquivo no S3
  const patientExams = await db
    .select({ id: exams.id, s3Key: exams.s3Key })
    .from(exams)
    .where(eq(exams.patientPhone, phone));

  // Deletar arquivos do S3 para cada exame com s3Key
  const { storageDelete } = await import("./storage");
  for (const exam of patientExams) {
    if (exam.s3Key) {
      try {
        await storageDelete(exam.s3Key);
      } catch (err) {
        console.warn(`[deletePatient] Falha ao deletar S3 key ${exam.s3Key}:`, err);
      }
    }
  }

  // Deletar todos os exames do paciente
  await db.delete(exams).where(eq(exams.patientPhone, phone));

  // Deletar a sessão/cadastro do paciente
  await db.delete(patientSessions).where(eq(patientSessions.phone, phone));

  // Registrar log de auditoria
  await createAuditLog({
    action: "exam_status_changed" as any,
    description: `Contato excluído: ${phone}. ${patientExams.length} exame(s) removido(s). Paciente deverá se recadastrar no próximo contato.`,
    performedBy,
    metadata: JSON.stringify({ phone, examsDeleted: patientExams.length }),
  });

  return patientExams.length;
}

/**
 * Exclui múltiplos contatos em lote.
 * @returns Total de exames excluídos
 */
export async function deletePatients(phones: string[], performedBy?: string): Promise<number> {
  let total = 0;
  for (const phone of phones) {
    total += await deletePatient(phone, performedBy);
  }
  return total;
}

// ─── AI Conversation Logs ─────────────────────────────────────────────────────

/**
 * Registra uma mensagem de conversa da IA no banco.
 */
export async function createAiConversationLog(data: InsertAiConversationLog) {
  const db = await getDb();
  if (!db) return;
  try {
    await db.insert(aiConversationLogs).values(data);
  } catch (err) {
    console.warn("[AI Log] Falha ao registrar conversa:", err);
  }
}

/**
 * Lista o histórico de conversas da IA com paginação.
 */
export async function listAiConversationLogs(limit = 100, offset = 0): Promise<AiConversationLog[]> {
  const db = await getDb();
  if (!db) return [];
  return db
    .select()
    .from(aiConversationLogs)
    .orderBy(desc(aiConversationLogs.createdAt))
    .limit(limit)
    .offset(offset);
}

/**
 * Conta o total de logs de conversa da IA.
 */
export async function countAiConversationLogs(): Promise<number> {
  const db = await getDb();
  if (!db) return 0;
  const result = await db.select({ count: sql<number>`count(*)` }).from(aiConversationLogs);
  return Number(result[0]?.count ?? 0);
}

/**
 * Lista conversas de um paciente específico pelo telefone.
 */
export async function listAiConversationsByPhone(phone: string, limit = 50): Promise<AiConversationLog[]> {
  const db = await getDb();
  if (!db) return [];
  return db
    .select()
    .from(aiConversationLogs)
    .where(eq(aiConversationLogs.patientPhone, phone))
    .orderBy(desc(aiConversationLogs.createdAt))
    .limit(limit);
}

/**
 * Lista pacientes únicos que tiveram conversas com a IA.
 */
export async function listAiConversationPatients() {
  const db = await getDb();
  if (!db) return [];
  const rows = await db
    .select({
      patientPhone: aiConversationLogs.patientPhone,
      patientName: aiConversationLogs.patientName,
      totalMessages: sql<number>`count(*)`,
      aiMessages: sql<number>`sum(${aiConversationLogs.wasAiResponse})`,
      lastMessageAt: sql<Date>`max(${aiConversationLogs.createdAt})`,
    })
    .from(aiConversationLogs)
    .groupBy(aiConversationLogs.patientPhone, aiConversationLogs.patientName)
    .orderBy(desc(sql`max(${aiConversationLogs.createdAt})`));
  return rows;
}
