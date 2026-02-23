# Documentação Técnica — Portal Seguro de Exames

**Versão:** 1.0.0  
**Data:** Fevereiro de 2026  
**Autor:** Manus AI  
**Repositório:** [github.com/lzacher/exam-secure-portal](https://github.com/lzacher/exam-secure-portal)  
**URL de Produção:** [https://examportal-ze9lozzd.manus.space](https://examportal-ze9lozzd.manus.space)

---

## 1. Visão Geral do Sistema

O **Portal Seguro de Exames** é uma aplicação web full-stack desenvolvida para receber exames médicos enviados por pacientes via WhatsApp Business, criptografá-los com AES-256-GCM e encaminhá-los automaticamente ao médico responsável por email. Todo o sistema foi projetado em conformidade com a **Lei Geral de Proteção de Dados (LGPD — Lei 13.709/2018)**, com rastreabilidade completa por meio de logs de auditoria.

O fluxo principal de dados segue a seguinte sequência: o paciente envia um arquivo PDF ou imagem pelo WhatsApp → o Twilio recebe a mensagem e aciona o webhook do portal → o servidor valida, criptografa e armazena o arquivo no S3 → o Resend envia o exame por email ao médico → o painel administrativo registra todo o histórico.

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
│   │   │   ├── Dashboard.tsx   # Painel com estatísticas
│   │   │   ├── Exams.tsx       # Listagem de exames recebidos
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
│   └── schema.ts               # Schema do banco de dados
├── TECHNICAL.md                # Este documento
└── MANUAL_USUARIO.md           # Manual do usuário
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
       ▼
Médico (Email: leonardo.zacher@gmail.com)
       │
       ▼
Painel Administrativo (Dashboard/Exames/Logs)
```

---

## 3. Módulos do Backend

### 3.1 Webhook Twilio (`server/webhookTwilio.ts`)

O webhook é o ponto de entrada do sistema. Ele recebe requisições `POST` do Twilio sempre que uma mensagem chega no número de WhatsApp configurado.

**Endpoint:** `POST /api/webhook/twilio`  
**Health check:** `GET /api/webhook/twilio`

A validação de segurança utiliza o algoritmo **HMAC-SHA1** para verificar a autenticidade da requisição. O Twilio assina cada requisição com o `TWILIO_AUTH_TOKEN` e envia a assinatura no header `X-Twilio-Signature`. O servidor recalcula a assinatura e compara — se não bater, retorna HTTP 403.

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

A criptografia utiliza o algoritmo **AES-256-GCM** (Advanced Encryption Standard com modo Galois/Counter Mode), que oferece três garantias simultâneas:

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

Todos os endpoints da API são expostos via tRPC. Os procedimentos protegidos (`protectedProcedure`) exigem autenticação via cookie de sessão JWT.

| Procedimento | Tipo | Proteção | Descrição |
|---|---|---|---|
| `auth.me` | query | pública | Retorna usuário autenticado |
| `auth.logout` | mutation | pública | Encerra sessão |
| `exams.list` | query | admin | Lista exames com paginação |
| `exams.getById` | query | admin | Busca exame por ID |
| `exams.resend` | mutation | admin | Reenvia exame por email |
| `exams.stats` | query | admin | Estatísticas do dashboard |
| `config.get` | query | admin | Retorna configuração do médico |
| `config.save` | mutation | admin | Salva configuração do médico |
| `audit.list` | query | admin | Lista logs de auditoria |
| `system.notifyOwner` | mutation | protegida | Envia notificação push |

---

## 4. Banco de Dados

### 4.1 Tabela `exams`

Armazena os metadados de cada exame recebido. O arquivo em si **nunca é armazenado no banco** — apenas a referência ao S3 e os parâmetros de criptografia.

| Coluna | Tipo | Descrição |
|---|---|---|
| `id` | INT PK | Identificador único auto-incrementado |
| `patientPhone` | VARCHAR(32) | Número do paciente em formato E.164 |
| `patientName` | VARCHAR(256) | Nome extraído da mensagem (opcional) |
| `twilioMessageSid` | VARCHAR(64) | SID único da mensagem no Twilio |
| `mimeType` | VARCHAR(64) | Tipo MIME do arquivo original |
| `originalFilename` | VARCHAR(256) | Nome gerado para o arquivo |
| `fileSize` | BIGINT | Tamanho em bytes |
| `s3Key` | VARCHAR(512) | Chave do arquivo criptografado no S3 |
| `encryptionIv` | VARCHAR(64) | IV AES-256-GCM em hexadecimal |
| `encryptionTag` | VARCHAR(64) | Auth tag AES-256-GCM em hexadecimal |
| `status` | ENUM | `received`, `encrypted`, `sent`, `error` |
| `errorMessage` | TEXT | Mensagem de erro (quando aplicável) |
| `sentToEmail` | VARCHAR(320) | Email do médico destinatário |
| `sentAt` | TIMESTAMP | Data/hora do envio |
| `createdAt` | TIMESTAMP | Data/hora de criação |
| `updatedAt` | TIMESTAMP | Data/hora da última atualização |

### 4.2 Tabela `doctor_configs`

Armazena as configurações do médico destinatário. O sistema suporta apenas um registro ativo (id=1).

| Coluna | Tipo | Descrição |
|---|---|---|
| `id` | INT PK | Identificador |
| `doctorName` | VARCHAR(256) | Nome completo do médico |
| `doctorEmail` | VARCHAR(320) | Email de destino dos exames |
| `doctorCrm` | VARCHAR(32) | CRM (opcional) |
| `specialty` | VARCHAR(128) | Especialidade (opcional) |
| `fromEmail` | VARCHAR(320) | Email remetente (configurado no Resend) |
| `fromName` | VARCHAR(128) | Nome exibido no remetente |
| `maxFileSizeBytes` | BIGINT | Tamanho máximo aceito (padrão: 10 MB) |
| `pushNotificationsEnabled` | INT | 1 = ativo, 0 = inativo |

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

**Tipos de ação registrados:** `exam_received`, `exam_encrypted`, `exam_uploaded_s3`, `exam_sent_email`, `exam_resent_email`, `exam_error`, `config_updated`, `admin_login`, `admin_viewed_exam`.

### 4.4 Tabela `users`

Gerenciada pelo sistema de autenticação Manus OAuth. O campo `role` controla o acesso ao painel administrativo — apenas usuários com `role = 'admin'` podem acessar os procedimentos protegidos.

---

## 5. Segurança e Conformidade LGPD

### 5.1 Medidas Técnicas Implementadas

O sistema implementa múltiplas camadas de proteção para dados de saúde, conforme exigido pelo **Art. 46 da LGPD** (medidas técnicas e administrativas de segurança):

**Criptografia em trânsito:** toda comunicação ocorre via HTTPS/TLS. O Twilio transmite os arquivos via HTTPS autenticado com `TWILIO_ACCOUNT_SID` e `TWILIO_AUTH_TOKEN`. O Resend transmite os emails via TLS.

**Criptografia em repouso:** todos os arquivos são criptografados com AES-256-GCM antes de serem armazenados no S3. As chaves de criptografia (IV e tag) ficam no banco de dados, separadas do arquivo criptografado no S3 — um atacante que obtivesse acesso apenas ao S3 não conseguiria decifrar os arquivos sem o banco de dados e a `ENCRYPTION_KEY`.

**Controle de acesso:** o painel administrativo exige autenticação via Manus OAuth. Apenas usuários com papel `admin` podem acessar dados de exames. As credenciais nunca são expostas no código-fonte ou no repositório GitHub.

**Rastreabilidade:** todos os eventos sobre dados sensíveis são registrados na tabela `audit_logs` com timestamp, IP de origem e descrição detalhada, permitindo auditoria completa conforme **Art. 37 da LGPD**.

**Validação de entrada:** o webhook valida a assinatura HMAC-SHA1 do Twilio, o tipo MIME do arquivo (apenas PDF, JPG, PNG) e o tamanho máximo (10 MB) antes de processar qualquer dado.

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

## 8. Deploy e Infraestrutura

O projeto é hospedado na plataforma **Manus**, que gerencia automaticamente:

- Servidor Node.js com Express (porta dinâmica)
- Banco de dados MySQL/TiDB gerenciado
- Armazenamento S3 para arquivos
- Certificado SSL/TLS automático
- Proxy reverso com headers `x-forwarded-*`
- Variáveis de ambiente seguras (nunca expostas no código)

O processo de deploy é feito pelo botão **Publish** no painel do Manus, que compila o frontend com Vite e inicia o servidor Express em modo produção.

---

## 9. Dependências Principais

| Pacote | Versão | Finalidade |
|---|---|---|
| `twilio` | — | SDK Twilio (webhook + validação de assinatura) |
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

Quando o número `+55 51 99964-6586` for aprovado no Twilio como WhatsApp Sender, basta atualizar a URL do webhook no console do Twilio para o novo número. A linha 42 do `webhookTwilio.ts` com a URL fixa de produção deve ser mantida, pois ela é usada para validação da assinatura.

### Verificando domínio de email no Resend

Para usar um domínio próprio como remetente (ex: `exames@seudominio.com.br`), cadastre o domínio em [resend.com/domains](https://resend.com/domains), configure os registros DNS indicados pelo Resend, e atualize o campo `fromEmail` nas Configurações do painel administrativo.

---

## Referências

[1]: https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709.htm "Lei Geral de Proteção de Dados — Lei 13.709/2018"
[2]: https://www.twilio.com/docs/usage/webhooks/webhooks-security "Twilio Webhooks Security — Validating Signatures"
[3]: https://resend.com/docs "Resend API Documentation"
[4]: https://nodejs.org/api/crypto.html#cryptocreatecipherivalgorithm-key-iv-options "Node.js Crypto — createCipheriv"
[5]: https://trpc.io/docs "tRPC Documentation"
[6]: https://orm.drizzle.team/docs/overview "Drizzle ORM Documentation"
