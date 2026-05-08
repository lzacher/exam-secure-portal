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
  /** Hash bcrypt da senha local (VPS mode — sem OAuth Manus) */
  passwordHash: varchar("passwordHash", { length: 255 }),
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
  /** Nome do paciente extraído da mensagem, se disponível */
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
    "downloading",
    "auto_downloading",
    "encrypted",
    "uploaded",
    "sent",
    "error",
    "failed",
  ])
    .default("received")
    .notNull(),
  /** Mensagem de erro, se houver */
  errorMessage: text("errorMessage"),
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
 * Apenas um registro ativo por vez (id=1 é o padrão).
 */
export const doctorConfigs = mysqlTable("doctor_configs", {
  id: int("id").autoincrement().primaryKey(),
  /** Nome do médico */
  doctorName: varchar("doctorName", { length: 256 }).notNull(),
  /** Email de destino dos exames (mantido para identificação, não usado para envio) */
  doctorEmail: varchar("doctorEmail", { length: 320 }).notNull(),
  /** CRM do médico */
  doctorCrm: varchar("doctorCrm", { length: 32 }),
  /** Especialidade */
  specialty: varchar("specialty", { length: 128 }),
  /** Tipos de arquivo aceitos (JSON array) - gerenciado via código */
  acceptedMimeTypes: text("acceptedMimeTypes"),
  /** Tamanho máximo em bytes (padrão 10 MB) */
  maxFileSizeBytes: bigint("maxFileSizeBytes", { mode: "number" }).default(
    10 * 1024 * 1024
  ),
  /** Prazo em dias para deleção automática de exames concluídos (0 = desativado) */
  autoDeleteDays: int("autoDeleteDays").default(0),
  // ── Configurações do Agente IA ──────────────────────────────────────────────
  /** Agente IA habilitado (1 = sim, 0 = não) */
  aiEnabled: int("aiEnabled").default(0).notNull(),
  /** API Key do Gemini (Google AI Studio) */
  geminiApiKey: varchar("geminiApiKey", { length: 256 }),
  /** Informações do consultório para o prompt da IA (horários, convênios, endereço, etc.) */
  aiClinicInfo: text("aiClinicInfo"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type DoctorConfig = typeof doctorConfigs.$inferSelect;
export type InsertDoctorConfig = typeof doctorConfigs.$inferInsert;

/**
 * Logs de auditoria para rastreabilidade conforme LGPD.
 * Registra todas as operações sobre dados sensíveis.
 */
export const auditLogs = mysqlTable("audit_logs", {
  id: int("id").autoincrement().primaryKey(),
  /** ID do exame relacionado, se aplicável */
  examId: int("examId"),
  /** Tipo de ação realizada */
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
    // Eventos de conversa WhatsApp (compat. com dados existentes)
    "conv_file_received",
    "conv_debounce_start",
    "conv_debounce_end",
    "conv_reply_sent",
    "conv_sim_received",
    "conv_nao_received",
    "conv_unknown_text",
  ]).notNull(),
  /** Descrição detalhada */
  description: text("description"),
  /** IP de origem (quando aplicável) */
  ipAddress: varchar("ipAddress", { length: 64 }),
  /** Usuário que executou a ação (admin) */
  performedBy: varchar("performedBy", { length: 256 }),
  /** Dados extras em JSON */
  metadata: text("metadata"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type AuditLog = typeof auditLogs.$inferSelect;
export type InsertAuditLog = typeof auditLogs.$inferInsert;

/**
 * Sessões de conversa dos pacientes.
 * Rastreia o estado da conversa e o nome coletado.
 */
export const patientSessions = mysqlTable("patient_sessions", {
  id: int("id").autoincrement().primaryKey(),
  /** Número de telefone do paciente (formato E.164) */
  phone: varchar("phone", { length: 32 }).notNull().unique(),
  /** Nome do paciente coletado via WhatsApp */
  patientName: varchar("patientName", { length: 256 }),
  /** Estado da conversa: 'new' = aguardando nome, 'named' = nome coletado */
  state: mysqlEnum("state", ["new", "named"]).default("new").notNull(),
  /** CPF do paciente (apenas dígitos, 11 chars) — agente v2 */
  cpf: varchar("cpf", { length: 11 }),
  /** Estado detalhado da máquina de estados — agente v2 */
  sessionState: varchar("sessionState", { length: 32 }).default("awaiting_name"),
  /** Contador de arquivos enviados na sessão atual — agente v2 */
  examsInSession: int("examsInSession").default(0),
  /** Número de tentativas de CPF inválido (máx 3) — agente v2 */
  cpfAttempts: int("cpfAttempts").default(0),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type PatientSession = typeof patientSessions.$inferSelect;
export type InsertPatientSession = typeof patientSessions.$inferInsert;

/**
 * Log de conversas da IA no WhatsApp.
 * Registra cada mensagem trocada entre paciente e agente IA.
 */
export const aiConversationLogs = mysqlTable("ai_conversation_logs", {
  id: int("id").autoincrement().primaryKey(),
  /** Número de telefone do paciente (formato E.164) */
  patientPhone: varchar("patientPhone", { length: 32 }).notNull(),
  /** Nome do paciente (se já coletado) */
  patientName: varchar("patientName", { length: 256 }),
  /** Mensagem enviada pelo paciente */
  userMessage: text("userMessage").notNull(),
  /** Resposta gerada (pela IA ou fallback fixo) */
  botResponse: text("botResponse").notNull(),
  /** Indica se a resposta foi gerada pela IA (1) ou pelo fallback fixo (0) */
  wasAiResponse: int("wasAiResponse").default(0).notNull(),
  /** Estado da conversa no momento da mensagem */
  sessionState: varchar("sessionState", { length: 32 }),
  /** ID do exame associado (se houver) */
  examId: int("examId"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
export type AiConversationLog = typeof aiConversationLogs.$inferSelect;
export type InsertAiConversationLog = typeof aiConversationLogs.$inferInsert;
