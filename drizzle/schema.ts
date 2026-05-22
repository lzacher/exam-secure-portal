import {
  int,
  mysqlEnum,
  mysqlTable,
  text,
  timestamp,
  varchar,
  bigint,
} from "drizzle-orm/mysql-core";

export const users = mysqlTable("users", {
  id: int("id").autoincrement().primaryKey(),
  openId: varchar("openId", { length: 64 }).notNull().unique(),
  name: text("name"),
  email: varchar("email", { length: 320 }),
  loginMethod: varchar("loginMethod", { length: 64 }),
  role: mysqlEnum("role", ["user", "admin"]).default("user").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
});

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;

/**
 * Tabela de exames recebidos via WhatsApp.
 * Armazena apenas metadados — o arquivo fica criptografado no S3.
 */
export const exams = mysqlTable("exams", {
  id: int("id").autoincrement().primaryKey(),
  /** Número de telefone do paciente (formato E.164) */
  patientPhone: varchar("patientPhone", { length: 32 }).notNull(),
  /** Nome do paciente retornado pela API de CPF (Receita Federal) */
  patientName: varchar("patientName", { length: 256 }),
  /** SID da mensagem no Twilio para rastreabilidade */
  twilioMessageSid: varchar("twilioMessageSid", { length: 64 }).unique(),
  /** Tipo MIME do arquivo original */
  mimeType: varchar("mimeType", { length: 64 }).notNull(),
  /** Nome original do arquivo */
  originalFilename: varchar("originalFilename", { length: 256 }),
  /** Tamanho do arquivo em bytes */
  fileSize: bigint("fileSize", { mode: "number" }),
  /** URL de mídia do Twilio (temporária, usada para download sob demanda pelo médico) */
  twilioMediaUrl: varchar("twilioMediaUrl", { length: 1024 }),
  /** Chave S3 do arquivo criptografado */
  s3Key: varchar("s3Key", { length: 512 }),
  /** IV (vetor de inicialização) AES-256-GCM em hex */
  encryptionIv: varchar("encryptionIv", { length: 64 }),
  /** Auth tag AES-256-GCM em hex */
  encryptionTag: varchar("encryptionTag", { length: 64 }),
  /** Status do processamento */
  status: mysqlEnum("status", [
    "received",
    "pending_download",
    "auto_downloading",
    "encrypted",
    "sent",
    "error",
    "failed",
  ])
    .default("received")
    .notNull(),
  /** Mensagem de erro, se houver */
  errorMessage: text("errorMessage"),
  /** Email do médico para o qual foi enviado */
  sentToEmail: varchar("sentToEmail", { length: 320 }),
  /** Data/hora do envio por email */
  sentAt: timestamp("sentAt"),
  /** Texto da mensagem enviada pelo paciente via WhatsApp */
  messageBody: text("messageBody"),
  /** Texto da resposta enviada ao paciente pelo médico */
  replyText: text("replyText"),
  /** Data/hora da deleção do arquivo S3 (deleção híbrida pós-conclusão) */
  deletedAt: timestamp("deletedAt"),
  /** Motivo da deleção: 'manual' | 'auto_cleanup' */
  deleteReason: varchar("deleteReason", { length: 32 }),
  /** Data/hora da resposta ao paciente */
  repliedAt: timestamp("repliedAt"),
  /** Indica se a resposta foi enviada ao paciente (1 = sim) */
  replySent: int("replySent").default(0),
  /** Status clínico do exame (visível ao médico no Dashboard) */
  clinicalStatus: mysqlEnum("clinicalStatus", [
    "received",
    "downloaded",
    "pending",
    "in_review",
    "completed",
  ])
    .default("received")
    .notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type Exam = typeof exams.$inferSelect;
export type InsertExam = typeof exams.$inferInsert;

/**
 * Configurações do médico destinatário.
 */
export const doctorConfigs = mysqlTable("doctor_configs", {
  id: int("id").autoincrement().primaryKey(),
  doctorName: varchar("doctorName", { length: 256 }).notNull(),
  doctorEmail: varchar("doctorEmail", { length: 320 }).notNull(),
  doctorCrm: varchar("doctorCrm", { length: 32 }),
  specialty: varchar("specialty", { length: 128 }),
  fromEmail: varchar("fromEmail", { length: 320 }).default("exames@noreply.com").notNull(),
  fromName: varchar("fromName", { length: 128 }).default("Portal Seguro de Exames").notNull(),
  acceptedMimeTypes: text("acceptedMimeTypes"),
  maxFileSizeBytes: bigint("maxFileSizeBytes", { mode: "number" }).default(
    10 * 1024 * 1024
  ),
  pushNotificationsEnabled: int("pushNotificationsEnabled").default(1),
  emailAttachmentEnabled: int("emailAttachmentEnabled").default(1),
  emailNotificationEnabled: int("emailNotificationEnabled").default(1),
  autoDeleteDays: int("autoDeleteDays").default(0),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type DoctorConfig = typeof doctorConfigs.$inferSelect;
export type InsertDoctorConfig = typeof doctorConfigs.$inferInsert;

/**
 * Logs de auditoria para rastreabilidade conforme LGPD.
 */
export const auditLogs = mysqlTable("audit_logs", {
  id: int("id").autoincrement().primaryKey(),
  examId: int("examId"),
  action: mysqlEnum("action", [
    "exam_received",
    "exam_encrypted",
    "exam_uploaded_s3",
    "exam_sent_email",
    "exam_resent_email",
    "exam_error",
    "exam_replied",
    "config_updated",
    "admin_login",
    "admin_viewed_exam",
    "admin_viewed_file",
    "exam_status_changed",
    "conv_file_received",
    "conv_debounce_start",
    "conv_debounce_end",
    "conv_reply_sent",
    "conv_sim_received",
    "conv_nao_received",
    "conv_unknown_text",
  ]).notNull(),
  description: text("description"),
  ipAddress: varchar("ipAddress", { length: 64 }),
  performedBy: varchar("performedBy", { length: 256 }),
  metadata: text("metadata"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type AuditLog = typeof auditLogs.$inferSelect;
export type InsertAuditLog = typeof auditLogs.$inferInsert;

/**
 * Sessões de conversa dos pacientes — v3 (Exam-secureCPF)
 *
 * Novos campos em relação ao v2:
 *   cpfVerified  → 1 = CPF confirmado via API externa; 0 = apenas validação local
 *   cpfApiName   → nome retornado pela API (Receita Federal), antes de qualquer edição
 */
export const patientSessions = mysqlTable("patient_sessions", {
  id: int("id").autoincrement().primaryKey(),
  /** Número de telefone do paciente (formato E.164) */
  phone: varchar("phone", { length: 32 }).notNull().unique(),
  /** Nome do paciente retornado pela API de CPF (usado para saudação e nos exames) */
  patientName: varchar("patientName", { length: 256 }),
  /** Estado legado do agente v1/v2 */
  state: mysqlEnum("state", ["new", "named"]).default("new").notNull(),
  /** CPF do paciente (apenas dígitos, 11 chars) */
  cpf: varchar("cpf", { length: 11 }),
  /** Estado detalhado da máquina de estados — agente v3 */
  sessionState: varchar("sessionState", { length: 32 }).default("awaiting_cpf"),
  /** Contador de arquivos enviados na sessão atual */
  examsInSession: int("examsInSession").default(0),
  /** Número de tentativas de CPF inválido (máx 3) */
  cpfAttempts: int("cpfAttempts").default(0),
  /**
   * Indica se o CPF foi verificado via API externa (FonteData / Receita Federal).
   * 1 = verificado via API; 0 = apenas validação local (mod-11).
   * NULL = sessão migrada de versão anterior (não verificado).
   */
  cpfVerified: int("cpfVerified").default(0),
  /**
   * Nome retornado pela API de CPF (nome oficial da Receita Federal).
   * Preservado mesmo que patientName seja editado manualmente no futuro.
   */
  cpfApiName: varchar("cpfApiName", { length: 256 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type PatientSession = typeof patientSessions.$inferSelect;
export type InsertPatientSession = typeof patientSessions.$inferInsert;
