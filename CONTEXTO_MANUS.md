# Contexto do Projeto — Portal Seguro de Exames

> **Leia este arquivo primeiro ao iniciar uma nova tarefa no Manus.**  
> Ele contém todas as informações necessárias para continuar o desenvolvimento, corrigir bugs ou adicionar funcionalidades ao projeto.

---

## 1. Identificação do Projeto

| Item | Valor |
|---|---|
| **Nome do projeto** | Portal Seguro de Exames |
| **Versão atual** | 1.1.0 |
| **Repositório GitHub** | `lzacher/exam-secure-portal` (privado) |
| **URL de produção** | https://examportal-ze9lozzd.manus.space |
| **Plataforma de hospedagem** | Manus (manus.im) |
| **Banco de dados** | TiDB Cloud (MySQL compatível) |
| **Armazenamento de arquivos** | S3 (gerenciado pelo Manus) |

---

## 2. O que o sistema faz

O Portal Seguro de Exames permite que pacientes enviem arquivos de exames médicos (PDF, JPG, PNG) via **WhatsApp**. O sistema:

1. Recebe o arquivo pelo webhook do **Twilio WhatsApp Sandbox**
2. Criptografa o arquivo com **AES-256-GCM**
3. Armazena o arquivo criptografado no **S3**
4. Envia um **email de notificação** ao médico via **Resend** (com ou sem anexo, conforme configuração)
5. Registra **logs de auditoria** para conformidade com a **LGPD**
6. Disponibiliza um **painel administrativo** para o médico visualizar exames, responder ao paciente e gerenciar o fluxo clínico

---

## 3. Stack Tecnológica

| Camada | Tecnologia |
|---|---|
| **Frontend** | React + TypeScript + Vite + TailwindCSS + shadcn/ui |
| **Backend** | Node.js + Express + tRPC |
| **ORM / Banco** | Drizzle ORM + TiDB Cloud (MySQL) |
| **Autenticação** | Manus OAuth (cookie de sessão JWT) |
| **WhatsApp** | Twilio API (Sandbox) |
| **Email** | Resend API |
| **Armazenamento** | AWS S3 (via Manus) |
| **Criptografia** | AES-256-GCM (Node.js crypto nativo) |
| **Gerenciador de pacotes** | pnpm |

---

## 4. Estrutura de Arquivos Importantes

```
exam-secure-portal/
├── client/src/pages/
│   ├── Home.tsx            — Landing pública com instruções para pacientes
│   ├── Dashboard.tsx       — Painel com estatísticas gerais
│   ├── Exams.tsx           — Lista de exames + Gerenciador de Exames (modal)
│   ├── Settings.tsx        — Configurações do médico e do sistema
│   └── AuditLogs.tsx       — Logs de auditoria LGPD
├── server/
│   ├── routers.ts          — Todos os procedimentos tRPC (API)
│   ├── examService.ts      — Lógica de processamento de exames
│   ├── webhookTwilio.ts    — Webhook POST /api/webhook/twilio
│   ├── crypto.ts           — Criptografia/descriptografia AES-256-GCM
│   ├── db.ts               — Queries do banco de dados (Drizzle)
│   └── storage.ts          — Upload/download S3
├── drizzle/
│   ├── schema.ts           — Schema completo do banco de dados
│   ├── 0000 a 0005         — Migrações SQL
├── CONTEXTO_MANUS.md       — Este arquivo (leia primeiro!)
├── MANUAL_USUARIO.md       — Manual do usuário v1.1.0
├── TECHNICAL.md            — Documentação técnica v1.0.0
└── TECHNICAL_v1.1.0.md     — Documentação técnica das novas funcionalidades
```

---

## 5. Variáveis de Ambiente (Manus Secrets)

Todas as variáveis abaixo são gerenciadas pelo Manus em **Settings → Secrets**. Nunca devem ser commitadas no repositório.

| Variável | Descrição |
|---|---|
| `TWILIO_ACCOUNT_SID` | Account SID do Twilio |
| `TWILIO_AUTH_TOKEN` | Auth Token do Twilio |
| `TWILIO_WHATSAPP_FROM` | Número do WhatsApp Sandbox (`whatsapp:+14155238886`) |
| `RESEND_API_KEY` | Chave de API do Resend para envio de emails |
| `ENCRYPTION_KEY` | Chave AES-256 em hex (64 chars) — **NUNCA ALTERAR** |
| `DATABASE_URL` | URL de conexão com o TiDB Cloud |
| `JWT_SECRET` | Segredo para assinar cookies de sessão |

---

## 6. Banco de Dados — Tabelas e Campos Principais

### Tabela `exams`

| Campo | Tipo | Descrição |
|---|---|---|
| `id` | INT PK | ID único do exame |
| `patientPhone` | VARCHAR(32) | Número do paciente (formato E.164) |
| `patientName` | VARCHAR(256) | Nome extraído da mensagem, se disponível |
| `mimeType` | VARCHAR(64) | Tipo do arquivo: `application/pdf`, `image/jpeg`, `image/png` |
| `originalFilename` | VARCHAR(256) | Nome original do arquivo |
| `fileSize` | BIGINT | Tamanho em bytes |
| `s3Key` | VARCHAR(512) | Chave do arquivo criptografado no S3 |
| `encryptionIv` | VARCHAR(64) | IV do AES-256-GCM em hex |
| `encryptionTag` | VARCHAR(64) | Auth tag do AES-256-GCM em hex |
| `status` | ENUM | `received`, `encrypted`, `sent`, `error` |
| `messageBody` | TEXT | Mensagem original do paciente via WhatsApp |
| `replyText` | TEXT | Texto da resposta enviada ao paciente |
| `repliedAt` | TIMESTAMP | Data/hora da resposta |
| `replySent` | INT | Flag: 1 = resposta enviada |
| `clinicalStatus` | ENUM | `received`, `in_review`, `completed` |
| `sentToEmail` | VARCHAR(320) | Email do médico para quem foi enviado |

### Tabela `doctor_configs`

| Campo | Tipo | Descrição |
|---|---|---|
| `doctorName` | VARCHAR(256) | Nome do médico destinatário |
| `doctorEmail` | VARCHAR(320) | Email de destino dos exames |
| `doctorCrm` | VARCHAR(32) | CRM do médico |
| `specialty` | VARCHAR(128) | Especialidade médica |
| `fromEmail` | VARCHAR(320) | Email remetente (Resend) |
| `maxFileSizeBytes` | BIGINT | Tamanho máximo de arquivo aceito |
| `pushNotificationsEnabled` | INT | 1 = notificações push ativas |
| `emailAttachmentEnabled` | INT | 1 = envia arquivo em anexo no email |

### Tabela `audit_logs` — Ações registradas

`exam_received`, `exam_encrypted`, `exam_uploaded_s3`, `exam_sent_email`, `exam_resent_email`, `exam_error`, `exam_replied`, `config_updated`, `admin_login`, `admin_viewed_exam`, `admin_viewed_file`, `exam_status_changed`

---

## 7. Endpoints da API

### Webhook (público)

| Método | Rota | Descrição |
|---|---|---|
| POST | `/api/webhook/twilio` | Recebe mensagens do WhatsApp via Twilio |
| GET | `/api/webhook/twilio` | Health check do webhook |

### tRPC (protegido — requer role `admin`)

| Procedimento | Tipo | Descrição |
|---|---|---|
| `exams.list` | query | Lista exames com paginação |
| `exams.getById` | query | Detalhes de um exame |
| `exams.getFileData` | query | Descriptografa e retorna arquivo em base64 |
| `exams.replyToPatient` | mutation | Envia resposta ao paciente via WhatsApp |
| `exams.updateClinicalStatus` | mutation | Atualiza status clínico |
| `exams.resend` | mutation | Reenvia exame por email (sempre com anexo) |
| `exams.stats` | query | Estatísticas do dashboard |
| `config.get` | query | Obtém configuração do médico |
| `config.upsert` | mutation | Salva configuração do médico |
| `audit.list` | query | Lista logs de auditoria |

---

## 8. Fluxo Completo de um Exame

```
Paciente (WhatsApp)
    │
    ▼
Twilio Sandbox (+1 415 523 8886)
    │  POST /api/webhook/twilio
    ▼
webhookTwilio.ts
    │  Valida assinatura HMAC
    ▼
examService.processExam()
    ├── Download do arquivo via Twilio API (autenticado)
    ├── Validação: tipo MIME + tamanho
    ├── Criptografia AES-256-GCM → encryptedBuffer
    ├── Upload S3 → s3Key aleatório (nanoid)
    ├── Email ao médico via Resend (com ou sem anexo)
    └── Notificação push (se ativado)
    │
    ▼
Banco TiDB — registro em `exams` + `audit_logs`
    │
    ▼
Painel Administrativo (médico)
    ├── Visualiza arquivo (descriptografa on-demand)
    ├── Atualiza status clínico
    └── Responde ao paciente via WhatsApp
```

---

## 9. Como Fazer Deploy de Atualizações

O processo correto para atualizar o projeto em produção é:

1. Fazer as alterações no código localmente (clonar `lzacher/exam-secure-portal`)
2. Commitar e fazer `git push origin main`
3. Acessar o painel do Manus em [manus.im](https://manus.im)
4. Abrir o projeto `exam-secure-portal`
5. Clicar no **ícone do GitHub** na barra superior para detectar os novos commits
6. Clicar em **Publish** para republicar
7. O Manus executa automaticamente `pnpm db:push` para aplicar as migrações

> **Importante:** As migrações do banco são aplicadas automaticamente pelo Manus durante o deploy. Nunca execute `db:push` manualmente em produção sem ter certeza do estado atual do banco.

---

## 10. Configuração do Twilio WhatsApp Sandbox

| Item | Valor |
|---|---|
| **Número do Sandbox** | `+1 415 523 8886` |
| **Código de ativação** | `join noon-store` |
| **URL do Webhook** | `https://examportal-ze9lozzd.manus.space/api/webhook/twilio` |
| **Método** | `POST` |
| **Localização no Console** | Messaging → Try it out → Send a WhatsApp message → Sandbox settings |

Para testar, o paciente deve enviar `join noon-store` para o número do sandbox antes de enviar o exame.

---

## 11. Configuração do Resend (Email)

| Item | Valor |
|---|---|
| **Domínio atual** | `onboarding@resend.dev` (domínio de teste) |
| **Limitação** | Máximo 100 emails/dia no plano gratuito |
| **Para produção real** | Verificar domínio próprio em [resend.com/domains](https://resend.com/domains) |

---

## 12. Bugs Corrigidos (Histórico)

| Bug | Solução aplicada |
|---|---|
| Sidebar não aparecia após login | `oauth.ts` redireciona para `/dashboard` após login bem-sucedido |
| Validação de assinatura Twilio falhando | URL fixa do portal adicionada como primeira variação na validação |
| `fromEmail` inválido | Corrigido para `onboarding@resend.dev` (domínio de teste Resend) |
| Webhook recebia mas não processava | Fluxo completo testado e corrigido com URL fixa |

---

## 13. Próximos Passos Sugeridos (Fase de Testes)

Durante a fase de testes, os problemas mais comuns a verificar são:

- Recebimento correto do arquivo via WhatsApp Sandbox
- Exibição do arquivo no visualizador do painel (PDF e imagens)
- Envio de resposta ao paciente via WhatsApp
- Funcionamento correto das transições de status clínico
- Recebimento do email de notificação pelo médico
- Correto registro nos logs de auditoria

---

*Arquivo gerado em fevereiro de 2026. Atualizar sempre que houver mudanças significativas na arquitetura ou configuração do projeto.*
