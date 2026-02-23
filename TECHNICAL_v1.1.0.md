# Documentação Técnica v1.1.0 — Gerenciador de Exames

**Versão:** 1.1.0  
**Data:** Fevereiro de 2026  
**Autor:** Manus AI  
**Repositório:** [github.com/lzacher/exam-secure-portal](https://github.com/lzacher/exam-secure-portal)

---

## 1. Visão Geral das Novas Funcionalidades

A versão 1.1.0 introduz o **Gerenciador de Exames**, um modal interativo no Dashboard que centraliza todas as operações relacionadas a um exame específico. Esta atualização visa aprimorar a usabilidade, a segurança e a conformidade com a LGPD, permitindo que o médico visualize arquivos, responda ao paciente e gerencie o fluxo de trabalho clínico sem sair do painel.

As principais funcionalidades adicionadas são:

- **Visualizador de Arquivos Seguro:** Descriptografa e renderiza o arquivo do exame (PDF/imagem) em tempo real no navegador, sem a necessidade de download.
- **Resposta ao Paciente via WhatsApp:** Permite enviar uma mensagem de texto diretamente para o número de WhatsApp do paciente a partir do painel.
- **Sistema de Status Clínico:** Introduz um fluxo de trabalho (`Recebido` → `Em Análise` → `Concluído`) para organizar a avaliação dos exames.
- **Controle de Anexo de Email:** Adiciona uma opção para enviar apenas uma notificação por email, sem o arquivo do exame em anexo, reforçando a segurança.

---

## 2. Alterações no Banco de Dados

As novas funcionalidades exigiram a adição de novos campos nas tabelas `exams` e `doctor_configs`, além da expansão do `enum` na tabela `audit_logs`.

### 2.1 Tabela `exams`

| Coluna | Tipo | Descrição |
|---|---|---|
| `messageBody` | TEXT | Armazena o texto da mensagem original enviada pelo paciente via WhatsApp. |
| `replyText` | TEXT | Armazena o conteúdo da resposta enviada pelo médico ao paciente. |
| `repliedAt` | TIMESTAMP | Registra a data e hora do envio da resposta. |
| `replySent` | INT | Flag (0 ou 1) que indica se uma resposta já foi enviada. |
| `clinicalStatus` | ENUM | Status do fluxo de trabalho clínico: `received`, `in_review`, `completed`. |

### 2.2 Tabela `doctor_configs`

| Coluna | Tipo | Descrição |
|---|---|---|
| `emailAttachmentEnabled` | INT | Flag (0 ou 1) que controla o envio de anexos. 1 = anexo ativado (padrão), 0 = anexo desativado (email de notificação leve). |

### 2.3 Tabela `audit_logs`

O `enum` da coluna `action` foi expandido para incluir os novos eventos de auditoria:

- `exam_replied`: Registrado quando um médico envia uma resposta ao paciente.
- `admin_viewed_file`: Registrado quando um arquivo de exame é descriptografado e visualizado no painel.
- `exam_status_changed`: Registrado sempre que o status clínico de um exame é alterado.

---

## 3. Backend: Novos Procedimentos tRPC

Três novos procedimentos foram adicionados ao `exams` router (`server/routers.ts`) para dar suporte ao Gerenciador de Exames.

### 3.1 `exams.getFileData`

Este procedimento `query` é responsável por fornecer o arquivo do exame de forma segura para o frontend.

- **Input:** `{ id: number }` (ID do exame)
- **Lógica:**
  1. Busca o exame no banco de dados.
  2. Valida se o exame possui `s3Key`, `encryptionIv` e `encryptionTag`.
  3. Faz o download do arquivo criptografado do S3.
  4. Descriptografa o buffer do arquivo usando a função `decryptBuffer`.
  5. Registra um log de auditoria com a ação `admin_viewed_file`.
  6. Retorna um objeto contendo o arquivo em `base64`, o `mimeType` e o `filename`.
- **Output:** `{ base64: string, mimeType: string, filename: string }`

### 3.2 `exams.replyToPatient`

Este procedimento `mutation` envia uma mensagem de resposta para o paciente via WhatsApp.

- **Input:** `{ id: number, message: string }`
- **Lógica:**
  1. Busca o exame no banco de dados para obter o número de telefone do paciente (`patientPhone`).
  2. Invoca a função `sendWhatsAppReply` do `examService` para enviar a mensagem via Twilio API.
  3. Atualiza o registro do exame no banco com o `replyText`, `repliedAt`, `replySent = 1` e, automaticamente, define o `clinicalStatus` como `completed`.
  4. Registra um log de auditoria com a ação `exam_replied`.
- **Output:** `{ success: true }`

### 3.3 `exams.updateClinicalStatus`

Este procedimento `mutation` atualiza o status clínico de um exame.

- **Input:** `{ id: number, clinicalStatus: "received" | "in_review" | "completed" }`
- **Lógica:**
  1. Busca o exame no banco de dados.
  2. Atualiza o campo `clinicalStatus` do exame com o valor fornecido.
  3. Registra um log de auditoria com a ação `exam_status_changed`, incluindo o novo status na descrição.
- **Output:** `{ success: true }`

---

## 4. Backend: Atualizações no `examService`

O `examService.ts` foi atualizado para acomodar as novas regras de negócio.

### 4.1 `sendWhatsAppReply`

Uma nova função foi exportada para encapsular a lógica de envio de mensagens via Twilio API.

- **Parâmetros:** `toPhone: string`, `message: string`
- **Lógica:**
  1. Obtém as credenciais do Twilio (`TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`) das variáveis de ambiente.
  2. Formata os números de telefone de origem e destino para o padrão `whatsapp:+1...`.
  3. Realiza uma requisição `POST` para o endpoint `Messages.json` da API do Twilio com os parâmetros `To`, `From` e `Body`.

### 4.2 Controle de Anexo de Email

A função `processExam` foi modificada para respeitar a flag `emailAttachmentEnabled`:

```typescript
// Decide se envia com anexo ou apenas notificação leve
const withAttachment = config.emailAttachmentEnabled !== 0;

await sendExamEmail({
  // ...
  fileBuffer: withAttachment ? fileBuffer : undefined,
  withAttachment,
});
```

Se `withAttachment` for `false`, o `fileBuffer` não é passado para a função `sendExamEmail`, e o corpo do email é modificado para instruir o médico a visualizar o exame no Dashboard.

---

## 5. Frontend: O Componente do Gerenciador de Exames

O arquivo `client/src/pages/Exams.tsx` foi extensivamente modificado para incluir o modal do Gerenciador de Exames, que é construído com os componentes `Dialog` e `Tabs` da biblioteca `shadcn/ui`.

- **Estado:** O componente gerencia o `selectedId` para controlar a abertura do modal e o `fileData` para armazenar o arquivo descriptografado.
- **Aba de Detalhes:**
  - Utiliza o hook `useQuery` do tRPC para buscar os detalhes do exame (`trpc.exams.getById`).
  - O controle de status clínico é renderizado dinamicamente e dispara a mutação `trpc.exams.updateClinicalStatus.useMutation` no `onClick`.
- **Aba de Visualização:**
  - O botão "Carregar e Visualizar" dispara a query `trpc.exams.getFileData.fetch`, que é uma forma de chamar uma query do tRPC imperativamente.
  - Uma vez que os dados do arquivo (`base64`) são recebidos, eles são renderizados em um `<iframe>` para PDFs ou em uma tag `<img>` para imagens.
- **Aba de Resposta:**
  - O `Textarea` é controlado pelo estado `replyMessage`.
  - O botão "Enviar Resposta" dispara a mutação `trpc.exams.replyToPatient.useMutation` com o ID do exame e o conteúdo da mensagem.

---

## 6. DDL (Data Definition Language)

As seguintes queries SQL foram executadas pelas migrações `0003` e `0004` para aplicar as mudanças no banco de dados.

### Migração 0003: `0003_exam_viewer_features.sql`

```sql
-- Adiciona campos para armazenar mensagem do paciente, resposta do médico
-- e controle de envio de email com/sem anexo
ALTER TABLE `exams`
  ADD COLUMN `messageBody` text AFTER `sentAt`,
  ADD COLUMN `replyText` text AFTER `messageBody`,
  ADD COLUMN `repliedAt` timestamp AFTER `replyText`,
  ADD COLUMN `replySent` int DEFAULT 0 AFTER `repliedAt`;

ALTER TABLE `doctor_configs`
  ADD COLUMN `emailAttachmentEnabled` int DEFAULT 1 AFTER `pushNotificationsEnabled`;

-- Atualiza enum de actions nos audit_logs
ALTER TABLE `audit_logs`
  MODIFY COLUMN `action` enum(
    'exam_received',
    'exam_encrypted',
    'exam_uploaded_s3',
    'exam_sent_email',
    'exam_resent_email',
    'exam_error',
    'exam_replied',
    'config_updated',
    'admin_login',
    'admin_viewed_exam',
    'admin_viewed_file'
  ) NOT NULL;
```

### Migração 0004: `0004_clinical_status.sql`

```sql
-- Adiciona campo clinicalStatus na tabela exams
-- e novo action exam_status_changed no audit_logs
ALTER TABLE `exams`
  ADD COLUMN `clinicalStatus` enum('received','in_review','completed') NOT NULL DEFAULT 'received';

-- Exames que já foram respondidos são marcados como concluídos automaticamente
UPDATE `exams` SET `clinicalStatus` = 'completed' WHERE `replySent` = 1;
```
