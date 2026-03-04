import { desc, eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/mysql2";
import {
  InsertUser,
  auditLogs,
  doctorConfigs,
  exams,
  patientSessions,
  users,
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
 */
export async function upsertPatientSession(phone: string, data: { patientName?: string; state?: "new" | "named" }) {
  const db = await getDb();
  if (!db) return;
  const existing = await getPatientSession(phone);
  if (existing) {
    await db.update(patientSessions).set(data).where(eq(patientSessions.phone, phone));
  } else {
    await db.insert(patientSessions).values({ phone, ...data });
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
