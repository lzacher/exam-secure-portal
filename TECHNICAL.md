# Documentação Técnica — Portal Seguro de Exames

**Versão:** 1.1.0  
**Data:** Fevereiro de 2026  
**Autor:** Manus AI  
**Repositório:** [github.com/lzacher/exam-secure-portal](https://github.com/lzacher/exam-secure-portal)  
**URL de Produção:** [https://examportal-ze9lozzd.manus.space](https://examportal-ze9lozzd.manus.space)

---

## Histórico de Versões

| Versão | Data | Descrição |
|---|---|---|
| 1.0.0 | 22/02/2026 | Versão inicial: webhook Twilio, criptografia AES-256-GCM, S3, Resend, painel administrativo |
| 1.1.0 | 23/02/2026 | Correção crítica de migração de banco; novas colunas em `exams` e `doctor_configs`; funcionalidade de resposta ao paciente via WhatsApp; status clínico do exame; fluxo completo validado em produção |

---

## 1. Visão Geral do Sistema

O **Portal Seguro de Exames** é uma aplicação web full-stack desenvolvida para receber exames médicos enviados por pacientes via WhatsApp Business, criptografá-los com AES-256-GCM e encaminhá-los automaticamente ao médico responsável por email. Todo o sistema foi projetado em conformidade com a **Lei Geral de Proteção de Dados (LGPD — Lei 13.709/2018)** [1], com rastreabilidade completa por meio de logs de auditoria.

O fluxo principal de dados segue a seguinte sequência: o paciente envia um arquivo PDF ou imagem pelo WhatsApp → o Twilio recebe a mensagem e aciona o webhook do portal → o servidor valida, criptografa e armazena o arquivo no S3 → o Resend envia o exame por email ao médico → o médico visualiza o exame no painel administrativo e pode responder ao paciente diretamente pelo Dashboard → a resposta é enviada de volta ao paciente via WhatsApp.

---

## 2. Arquitetura Técnica

### 2.1 Stack de Tecnologias

| Camada | Tecnologia | Versão |
|---|---|---|
| Frontend | React | 19.x |
| Estilização | Tailwind CSS | 4.x |
| Componentes UI | shadcn/ui + Radix UI | — |
| Backend | Express.js | 4.x |
| API Layer | tRPC | 11.x |
| Banco de Dados | MySQL / TiDB (via Drizzle ORM) | — |
| Armazenamento | AWS S3 (via Manus Storage) | — |
| Autenticação | Manus OAuth (JWT + cookie) | — |
| WhatsApp | Twilio WhatsApp Business API | — |
| Email | Resend API | — |
| Linguagem | TypeScript | 5.9.x |
| Runtime | Node.js | 22.x |
| Gerenciador de Pacotes | pnpm | 10.x |

### 2.2 Estrutura de Diretórios

```
exam-secure-portal/
├── client/                     # Frontend React
│   ├── src/
│   │   ├── pages/              # Páginas da aplicação
│   │   │   ├── Home.tsx        # Página pública para pacientes
│   │   │   ├── Dashboard.tsx   # Painel com estatísticas e exames recentes
│   │   │   ├── Exams.tsx       # Listagem de exames + resposta ao paciente
│   │   │   ├── Settings.tsx    # Configurações do médico
│   │   │   └── AuditLogs.tsx   # Logs de auditoria LGPD
│   │   ├── components/         # Componentes reutilizáveis
│   │   │   └── DashboardLayout.tsx  # Layout com sidebar
│   │   └── lib/trpc.ts         # Cliente tRPC
├── server/                     # Backend Express
│   ├── webhookTwilio.ts        # Endpoint do webhook Twilio
│   ├── examService.ts          # Serviço de processamento de exames
│   ├── crypto.ts               # Módulo de criptografia AES-256-GCM
│   ├── db.ts                   # Helpers de banco de dados
│   ├── routers.ts              # Procedimentos tRPC
│   ├── storage.ts              # Helpers S3
│   └── exam.test.ts            # Testes unitários
├── drizzle/
│   ├── schema.ts               # Schema do banco de dados
│   ├── 0000_safe_shatterstar.sql
│   ├── 0001_familiar_puppet_master.sql
│   ├── 0002_lame_lockjaw.sql
│   └── 0003_all_new_features.sql  # Migração v1.1.0
├── TECHNICAL.md                # Este documento
├── MANUAL_USUARIO.md           # Manual do usuário
└── CONTEXTO_MANUS.md           # Contexto para novas sessões do Manus AI
```

### 2.3 Diagrama de Fluxo de Dados

```
Paciente (WhatsApp)
       │
       │  Envia PDF/Imagem
       ▼
Twilio WhatsApp Business (+1 415 523 8886)
       │
       │  POST /api/webhook/twilio
       │  Header: X-Twilio-Signature (HMAC-SHA1)
       ▼
webhookTwilio.ts
       │  1. Valida assinatura HMAC-SHA1
       │  2. Responde TwiML ao Twilio (< 5s)
       │  3. Processa em background (setImmediate)
       ▼
examService.ts
       │  4. Download do arquivo via Twilio API (autenticado)
       │  5. Valida MIME type e tamanho (máx. 10 MB)
       │  6. Criptografa com AES-256-GCM
       │  7. Upload para S3 (chave não-enumerável)
       │  8. Envia email via Resend com arquivo em anexo
       │  9. Registra logs de auditoria em cada etapa
       │ 10. Envia notificação push ao médico
       ▼
Médico (Email: leonardo.zacher@gmail.com)
       │
       ▼
Painel Administrativo (Dashboard/Exames/Logs)
       │
       │  Médico responde ao paciente pelo Dashboard
       ▼
Twilio → Paciente recebe resposta via WhatsApp
```

---

## 3. Módulos do Backend

### 3.1 Webhook Twilio (`server/webhookTwilio.ts`)

O webhook é o ponto de entrada do sistema. Ele recebe requisições `POST` do Twilio sempre que uma mensagem chega no número de WhatsApp configurado.

**Endpoint:** `POST /api/webhook/twilio`  
**Health check:** `GET /api/webhook/twilio`

A validação de segurança utiliza o algoritmo **HMAC-SHA1** para verificar a autenticidade da requisição [2]. O Twilio assina cada requisição com o `TWILIO_AUTH_TOKEN` e envia a assinatura no header `X-Twilio-Signature`. O servidor recalcula a assinatura e compara — se não bater, retorna HTTP 403.

Uma particularidade importante: em ambientes com proxy reverso (como o Manus), a URL reconstruída pelo servidor pode diferir da URL que o Twilio usou para assinar. Por isso, o código tenta **múltiplas variações de URL** (URL fixa de produção, `x-forwarded-host`, `host` nativo) até encontrar uma que valide com sucesso.

O webhook responde ao Twilio imediatamente com uma mensagem TwiML de confirmação ao paciente e processa o exame de forma assíncrona via `setImmediate`, evitando timeout na resposta (o Twilio aguarda no máximo 15 segundos).

### 3.2 Serviço de Exames (`server/examService.ts`)

Este módulo orquestra todo o pipeline de processamento de um exame recebido. As etapas são executadas em sequência, com registro de log de auditoria em cada uma:

| Etapa | Ação | Log Gerado |
|---|---|---|
| 1 | Validação do tipo MIME | — |
| 2 | Criação do registro no banco | `exam_received` |
| 3 | Download do arquivo via Twilio API | — |
| 4 | Validação do tamanho (máx. 10 MB) | — |
| 5 | Criptografia AES-256-GCM | `exam_encrypted` |
| 6 | Upload para S3 | `exam_uploaded_s3` |
| 7 | Envio de email via Resend | `exam_sent_email` |
| 8 | Notificação push ao médico | — |

Em caso de erro em qualquer etapa, o status do exame é atualizado para `error` com a mensagem de erro, e um log `exam_error` é registrado.

**Tipos de arquivo aceitos:** `application/pdf`, `image/jpeg`, `image/png`  
**Tamanho máximo:** 10 MB (10.485.760 bytes)

### 3.3 Módulo de Criptografia (`server/crypto.ts`)

A criptografia utiliza o algoritmo **AES-256-GCM** (Advanced Encryption Standard com modo Galois/Counter Mode) [4], que oferece três garantias simultâneas:

> **Confidencialidade** — o conteúdo do arquivo é ilegível sem a chave. **Integridade** — qualquer alteração no arquivo criptografado é detectada pela authentication tag. **Autenticidade** — garante que o arquivo não foi modificado por terceiros.

A chave de criptografia é derivada da variável de ambiente `ENCRYPTION_KEY` usando **PBKDF2 com SHA-256** e 100.000 iterações, gerando uma chave de 256 bits (32 bytes). Para cada arquivo, um **IV (vetor de inicialização) aleatório de 128 bits** é gerado, garantindo que dois arquivos idênticos produzam criptogramas diferentes.

O banco de dados armazena apenas os metadados do arquivo (IV e authentication tag em hexadecimal) — **nunca o arquivo em texto claro**. O arquivo criptografado fica no S3 com uma chave não-enumerável gerada por `nanoid(32)`.

```typescript
// Parâmetros do algoritmo
ALGORITHM = "aes-256-gcm"
IV_LENGTH  = 16 bytes (128 bits)
TAG_LENGTH = 16 bytes (128 bits)
KEY_LENGTH = 32 bytes (256 bits)
PBKDF2 iterations = 100.000
```

### 3.4 Helpers de Banco de Dados (`server/db.ts`)

O módulo expõe funções de acesso ao banco de dados organizadas por entidade. As principais são:

| Função | Descrição |
|---|---|
| `createExam(data)` | Cria um novo registro de exame |
| `updateExam(id, data)` | Atualiza campos de um exame |
| `getExamById(id)` | Busca exame por ID |
| `listExams(limit, offset)` | Lista exames com paginação |
| `getDoctorConfig()` | Retorna configuração do médico |
| `upsertDoctorConfig(data)` | Cria ou atualiza configuração |
| `createAuditLog(data)` | Registra evento de auditoria |
| `listAuditLogs(limit, offset)` | Lista logs com paginação |

### 3.5 Procedimentos tRPC (`server/routers.ts`)

Todos os endpoints da API são expostos via tRPC [5]. Os procedimentos protegidos (`adminProcedure`) exigem autenticação via cookie de sessão JWT e papel `admin`.

| Procedimento | Tipo | Proteção | Descrição |
|---|---|---|---|
| `auth.me` | query | pública | Retorna usuário autenticado |
| `auth.logout` | mutation | pública | Encerra sessão |
| `exams.list` | query | admin | Lista exames com paginação |
| `exams.getById` | query | admin | Busca exame por ID |
| `exams.getFileData` | query | admin | Descriptografa e retorna arquivo em base64 |
| `exams.replyToPatient` | mutation | admin | Envia resposta ao paciente via WhatsApp |
| `exams.updateClinicalStatus` | mutation | admin | Atualiza status clínico do exame |
| `exams.resend` | mutation | admin | Reenvia exame por email |
| `exams.stats` | query | admin | Estatísticas do dashboard |
| `config.get` | query | admin | Retorna configuração do médico |
| `config.upsert` | mutation | admin | Salva configuração do médico |
| `audit.list` | query | admin | Lista logs de auditoria |
| `system.notifyOwner` | mutation | protegida | Envia notificação push |

---

## 4. Banco de Dados

### 4.1 Tabela `exams`

Armazena os metadados de cada exame recebido. O arquivo em si **nunca é armazenado no banco** — apenas a referência ao S3 e os parâmetros de criptografia.

| Coluna | Tipo | Descrição | Adicionado em |
|---|---|---|---|
| `id` | INT PK | Identificador único auto-incrementado | v1.0.0 |
| `patientPhone` | VARCHAR(32) | Número do paciente em formato E.164 | v1.0.0 |
| `patientName` | VARCHAR(256) | Nome extraído da mensagem (opcional) | v1.0.0 |
| `twilioMessageSid` | VARCHAR(64) | SID único da mensagem no Twilio | v1.0.0 |
| `mimeType` | VARCHAR(64) | Tipo MIME do arquivo original | v1.0.0 |
| `originalFilename` | VARCHAR(256) | Nome gerado para o arquivo | v1.0.0 |
| `fileSize` | BIGINT | Tamanho em bytes | v1.0.0 |
| `s3Key` | VARCHAR(512) | Chave do arquivo criptografado no S3 | v1.0.0 |
| `encryptionIv` | VARCHAR(64) | IV AES-256-GCM em hexadecimal | v1.0.0 |
| `encryptionTag` | VARCHAR(64) | Auth tag AES-256-GCM em hexadecimal | v1.0.0 |
| `status` | ENUM | `received`, `encrypted`, `sent`, `error` | v1.0.0 |
| `errorMessage` | TEXT | Mensagem de erro (quando aplicável) | v1.0.0 |
| `sentToEmail` | VARCHAR(320) | Email do médico destinatário | v1.0.0 |
| `sentAt` | TIMESTAMP | Data/hora do envio | v1.0.0 |
| `messageBody` | TEXT | Texto da mensagem enviada pelo paciente | **v1.1.0** |
| `replyText` | TEXT | Texto da resposta enviada ao paciente | **v1.1.0** |
| `repliedAt` | TIMESTAMP | Data/hora da resposta | **v1.1.0** |
| `replySent` | INT | 1 = resposta enviada, 0 = não enviada | **v1.1.0** |
| `clinicalStatus` | ENUM | `received`, `in_review`, `completed` | **v1.1.0** |
| `createdAt` | TIMESTAMP | Data/hora de criação | v1.0.0 |
| `updatedAt` | TIMESTAMP | Data/hora da última atualização | v1.0.0 |

### 4.2 Tabela `doctor_configs`

Armazena as configurações do médico destinatário. O sistema suporta apenas um registro ativo (id=1).

| Coluna | Tipo | Descrição | Adicionado em |
|---|---|---|---|
| `id` | INT PK | Identificador | v1.0.0 |
| `doctorName` | VARCHAR(256) | Nome completo do médico | v1.0.0 |
| `doctorEmail` | VARCHAR(320) | Email de destino dos exames | v1.0.0 |
| `doctorCrm` | VARCHAR(32) | CRM (opcional) | v1.0.0 |
| `specialty` | VARCHAR(128) | Especialidade (opcional) | v1.0.0 |
| `fromEmail` | VARCHAR(320) | Email remetente (configurado no Resend) | v1.0.0 |
| `fromName` | VARCHAR(128) | Nome exibido no remetente | v1.0.0 |
| `maxFileSizeBytes` | BIGINT | Tamanho máximo aceito (padrão: 10 MB) | v1.0.0 |
| `pushNotificationsEnabled` | INT | 1 = ativo, 0 = inativo | v1.0.0 |
| `emailAttachmentEnabled` | INT | 1 = envia com anexo, 0 = apenas notificação | **v1.1.0** |

### 4.3 Tabela `audit_logs`

Registra todas as operações sobre dados sensíveis para rastreabilidade conforme LGPD.

| Coluna | Tipo | Descrição |
|---|---|---|
| `id` | INT PK | Identificador |
| `examId` | INT | Referência ao exame (FK) |
| `action` | ENUM | Tipo de ação (ver lista abaixo) |
| `description` | TEXT | Descrição detalhada |
| `ipAddress` | VARCHAR(64) | IP de origem |
| `performedBy` | VARCHAR(256) | Usuário admin (quando aplicável) |
| `metadata` | TEXT | Dados extras em JSON |
| `createdAt` | TIMESTAMP | Data/hora do evento |

**Tipos de ação registrados (v1.1.0):** `exam_received`, `exam_encrypted`, `exam_uploaded_s3`, `exam_sent_email`, `exam_resent_email`, `exam_error`, `exam_replied`, `config_updated`, `admin_login`, `admin_viewed_exam`, `admin_viewed_file`, `exam_status_changed`.

### 4.4 Tabela `users`

Gerenciada pelo sistema de autenticação Manus OAuth. O campo `role` controla o acesso ao painel administrativo — apenas usuários com `role = 'admin'` podem acessar os procedimentos protegidos.

### 4.5 Migrações do Banco de Dados

As migrações são gerenciadas pelo **Drizzle ORM** [6] e registradas na tabela `__drizzle_migrations`. O arquivo de migração mais recente é `drizzle/0003_all_new_features.sql`.

> **Atenção para novos ambientes:** ao configurar o sistema em um novo ambiente (ou após restaurar o banco), é obrigatório executar `pnpm db:push` para garantir que todas as migrações estejam aplicadas. A ausência das colunas da v1.1.0 causa falha silenciosa nas queries do Drizzle ORM (erro "Unknown column"), fazendo a lista de exames aparecer vazia no Dashboard mesmo com dados no banco.

```bash
# Aplicar todas as migrações pendentes
cd exam-secure-portal
pnpm db:push
```

---

## 5. Segurança e Conformidade LGPD

### 5.1 Medidas Técnicas Implementadas

O sistema implementa múltiplas camadas de proteção para dados de saúde, conforme exigido pelo **Art. 46 da LGPD** [1] (medidas técnicas e administrativas de segurança):

**Criptografia em trânsito:** toda comunicação ocorre via HTTPS/TLS. O Twilio transmite os arquivos via HTTPS autenticado com `TWILIO_ACCOUNT_SID` e `TWILIO_AUTH_TOKEN`. O Resend transmite os emails via TLS.

**Criptografia em repouso:** todos os arquivos são criptografados com AES-256-GCM antes de serem armazenados no S3. As chaves de criptografia (IV e tag) ficam no banco de dados, separadas do arquivo criptografado no S3 — um atacante que obtivesse acesso apenas ao S3 não conseguiria decifrar os arquivos sem o banco de dados e a `ENCRYPTION_KEY`.

**Controle de acesso:** o painel administrativo exige autenticação via Manus OAuth. Apenas usuários com papel `admin` podem acessar dados de exames. As credenciais nunca são expostas no código-fonte ou no repositório GitHub.

**Rastreabilidade:** todos os eventos sobre dados sensíveis são registrados na tabela `audit_logs` com timestamp, IP de origem e descrição detalhada, permitindo auditoria completa conforme **Art. 37 da LGPD** [1].

**Validação de entrada:** o webhook valida a assinatura HMAC-SHA1 do Twilio [2], o tipo MIME do arquivo (apenas PDF, JPG, PNG) e o tamanho máximo (10 MB) antes de processar qualquer dado.

### 5.2 Dados Pessoais Tratados

| Dado | Base Legal (LGPD) | Finalidade |
|---|---|---|
| Número de telefone do paciente | Legítimo interesse / Saúde (Art. 11) | Identificação e rastreabilidade |
| Nome do paciente (quando informado) | Saúde (Art. 11) | Identificação no email ao médico |
| Arquivo de exame (PDF/imagem) | Saúde (Art. 11) | Encaminhamento ao médico |
| IP de origem | Legítimo interesse | Auditoria de segurança |

---

## 6. Variáveis de Ambiente

Todas as credenciais são gerenciadas pelo ambiente seguro do Manus e **nunca devem ser commitadas no repositório**. As variáveis necessárias são:

| Variável | Descrição | Onde Obter |
|---|---|---|
| `TWILIO_ACCOUNT_SID` | SID da conta Twilio | Console Twilio → Account Info |
| `TWILIO_AUTH_TOKEN` | Token de autenticação Twilio | Console Twilio → Account Info |
| `RESEND_API_KEY` | Chave da API do Resend | resend.com/api-keys |
| `ENCRYPTION_KEY` | Chave mestra de criptografia (64 chars hex) | Gerada automaticamente pelo Manus |
| `DATABASE_URL` | String de conexão MySQL/TiDB | Gerenciado pelo Manus |
| `JWT_SECRET` | Segredo para assinar cookies de sessão | Gerenciado pelo Manus |
| `VITE_APP_ID` | ID da aplicação Manus OAuth | Gerenciado pelo Manus |

---

## 7. Testes

O projeto possui **13 testes unitários** organizados em dois arquivos:

**`server/auth.logout.test.ts`** — testa o procedimento de logout, verificando que o cookie de sessão é removido corretamente com as opções de segurança adequadas (`httpOnly`, `secure`, `sameSite: none`).

**`server/exam.test.ts`** — cobre os módulos principais do sistema:

| Grupo de Testes | Casos Cobertos |
|---|---|
| Criptografia | Criptografar e descriptografar buffer, integridade da tag, erro com chave inválida |
| Validação de arquivo | Tipos aceitos (PDF, JPG, PNG), tipos rejeitados (MP4, DOCX), limite de tamanho |
| Configuração do médico | Salvar e recuperar configuração, validação de campos obrigatórios |
| Webhook Twilio | Resposta a mensagem sem arquivo, resposta a mensagem com arquivo |

Para executar os testes:

```bash
cd exam-secure-portal
pnpm test
```

---

## 8. Deploy e Publicação

### 8.1 Infraestrutura

O projeto é hospedado na plataforma **Manus**, que gerencia automaticamente:

- Servidor Node.js com Express (porta dinâmica)
- Banco de dados MySQL/TiDB gerenciado
- Armazenamento S3 para arquivos
- Certificado SSL/TLS automático
- Proxy reverso com headers `x-forwarded-*`
- Variáveis de ambiente seguras (nunca expostas no código)

### 8.2 Procedimento de Publicação

O processo de publicação segue os seguintes passos:

**Passo 1 — Salvar Checkpoint**

Antes de publicar, é necessário salvar um checkpoint no Manus. O checkpoint captura o estado atual do código e o registra no GitHub automaticamente.

```
No painel do Manus AI → aguardar a mensagem "Checkpoint saved" com o version_id
```

**Passo 2 — Publicar pelo Painel**

Após o checkpoint ser salvo, o botão **Publish** fica disponível no cabeçalho superior direito do painel de gerenciamento (Management UI).

```
Management UI → cabeçalho → botão "Publish" → confirmar
```

**Passo 3 — Verificar a Publicação**

Após alguns instantes, o portal estará disponível na URL de produção:

```
https://examportal-ze9lozzd.manus.space/
```

> **Importante:** As migrações de banco de dados são aplicadas ao banco compartilhado de produção, não ao banco local. Ao publicar uma nova versão que inclua alterações de schema, execute `pnpm db:push` antes de publicar para garantir que o banco esteja sincronizado com o schema do código.

### 8.3 Sincronização com GitHub

O checkpoint salva automaticamente o código no repositório privado `lzacher/exam-secure-portal` (branch `main`). Para verificar o estado do repositório:

```bash
cd exam-secure-portal
git log --oneline -5   # últimos 5 commits
git status             # alterações pendentes
```

### 8.4 Rollback

Em caso de problemas após a publicação, é possível reverter para um checkpoint anterior diretamente pelo painel de gerenciamento do Manus:

```
Management UI → Checkpoints → selecionar versão anterior → botão "Rollback"
```

---

## 9. Dependências Principais

| Pacote | Versão | Finalidade |
|---|---|---|
| `twilio` | — | SDK Twilio (webhook + validação de assinatura + envio de WhatsApp) |
| `resend` | — | SDK Resend (envio de email com anexo) |
| `drizzle-orm` | ^0.44.5 | ORM para MySQL/TiDB |
| `@aws-sdk/client-s3` | ^3.693.0 | Upload de arquivos para S3 |
| `@trpc/server` | ^11.6.0 | Framework de API type-safe |
| `axios` | ^1.12.0 | Download de arquivos do Twilio |
| `nanoid` | ^5.1.5 | Geração de chaves S3 não-enumeráveis |
| `zod` | ^4.1.12 | Validação de schemas de entrada |
| `jose` | 6.1.0 | Assinatura e verificação de JWT |
| `vitest` | ^2.1.4 | Framework de testes unitários |

---

## 10. Manutenção e Evolução

### Adicionando suporte a múltiplos médicos

O schema atual suporta apenas um registro em `doctor_configs`. Para suportar múltiplos médicos, seria necessário: adicionar uma coluna `whatsappNumber` em `doctor_configs` para roteamento por número de destino, e modificar `examService.ts` para buscar a configuração correta com base no número Twilio que recebeu a mensagem.

### Ativando número WhatsApp Business próprio

Quando o número `+55 51 99964-6586` for aprovado no Twilio como WhatsApp Sender, basta atualizar a URL do webhook no console do Twilio para o novo número. A linha com a URL fixa de produção em `webhookTwilio.ts` deve ser mantida, pois ela é usada para validação da assinatura HMAC-SHA1.

### Verificando domínio de email no Resend

Para usar um domínio próprio como remetente (ex: `exames@seudominio.com.br`), cadastre o domínio em [resend.com/domains](https://resend.com/domains) [3], configure os registros DNS indicados pelo Resend, e atualize o campo `fromEmail` nas Configurações do painel administrativo.

### Aplicando migrações em novos ambientes

Ao configurar o sistema em um novo ambiente ou após restaurar o banco de dados, execute sempre:

```bash
pnpm db:push
```

Este comando aplica todas as migrações pendentes e sincroniza o schema do banco com o arquivo `drizzle/schema.ts`. A ausência deste passo pode causar erros silenciosos nas queries do Drizzle ORM.

---

## 11. Registro de Bugs Corrigidos

### v1.1.0 — 23/02/2026: Lista de exames vazia no Dashboard

**Sintoma:** O Dashboard exibia os contadores corretamente (ex: "4 exames enviados") mas a seção "Exames Recentes" mostrava "Nenhum exame recebido ainda", mesmo com dados no banco.

**Causa raiz:** A migração `0003_all_new_features.sql` (adicionada no GitHub em sessão anterior) nunca havia sido aplicada ao banco de produção. O Drizzle ORM gerava queries `SELECT` incluindo as colunas novas (`clinicalStatus`, `replyText`, `repliedAt`, `replySent`, `messageBody`), e o MySQL retornava erro `ER_BAD_FIELD_ERROR: Unknown column 'clinicalStatus'`. Este erro fazia a query falhar silenciosamente — o tRPC retornava `undefined` para `examsList`, e o componente React exibia o estado vazio.

Os contadores funcionavam porque usavam `SELECT COUNT(*)`, que não referencia colunas específicas.

**Solução aplicada:**

1. Aplicação manual das colunas faltantes via `node` + `mysql2`:
   ```sql
   ALTER TABLE exams ADD COLUMN messageBody TEXT;
   ALTER TABLE exams ADD COLUMN replyText TEXT;
   ALTER TABLE exams ADD COLUMN repliedAt TIMESTAMP NULL;
   ALTER TABLE exams ADD COLUMN replySent INT DEFAULT 0;
   ALTER TABLE exams ADD COLUMN clinicalStatus ENUM('received','in_review','completed') NOT NULL DEFAULT 'received';
   ALTER TABLE doctor_configs ADD COLUMN emailAttachmentEnabled INT DEFAULT 1;
   ```

2. Atualização do enum `action` em `audit_logs` para incluir os novos valores (`exam_replied`, `admin_viewed_file`, `exam_status_changed`).

3. Sincronização da tabela `__drizzle_migrations` com os hashes das migrações aplicadas.

4. Confirmação com `pnpm db:push` → "No schema changes, nothing to migrate".

**Prevenção:** Sempre executar `pnpm db:push` após sincronizar código do GitHub que contenha novas migrações, antes de publicar.

---

## Referências

[1]: https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709.htm "Lei Geral de Proteção de Dados — Lei 13.709/2018"
[2]: https://www.twilio.com/docs/usage/webhooks/webhooks-security "Twilio Webhooks Security — Validating Signatures"
[3]: https://resend.com/docs "Resend API Documentation"
[4]: https://nodejs.org/api/crypto.html#cryptocreatecipherivalgorithm-key-iv-options "Node.js Crypto — createCipheriv"
[5]: https://trpc.io/docs "tRPC Documentation"
[6]: https://orm.drizzle.team/docs/overview "Drizzle ORM Documentation"
