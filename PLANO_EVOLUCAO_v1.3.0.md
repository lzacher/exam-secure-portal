# Plano de Evolução — Portal Seguro de Exames v1.3.0

**Documento:** Plano de Desenvolvimento  
**Versão alvo:** 1.3.0  
**Versão atual em produção:** 1.2.0 (checkpoint `16db45eb`)  
**Elaborado em:** Março de 2026  
**Portal:** [https://examportal-ze9lozzd.manus.space](https://examportal-ze9lozzd.manus.space)  
**Repositório:** [github.com/lzacher/exam-secure-portal](https://github.com/lzacher/exam-secure-portal)

---

## 1. Estado Atual do Sistema (v1.2.0)

O sistema está em plena operação em produção com as seguintes funcionalidades consolidadas:

| Funcionalidade | Status |
|---|---|
| Recebimento de exames via WhatsApp (+55 51 9964-6586) | Operacional |
| Criptografia AES-256-GCM dos arquivos | Operacional |
| Armazenamento no S3 | Operacional |
| Envio de email ao médico via Resend (com ou sem anexo) | Operacional |
| Notificação push ao médico | Operacional |
| Coleta do nome do paciente na primeira conversa | Operacional |
| Painel administrativo (Dashboard, Exames, Logs, Configurações) | Operacional |
| Resposta ao paciente via WhatsApp pelo Dashboard | Operacional |
| Status clínico do exame (Recebido / Em Análise / Concluído) | Operacional |
| Logs de auditoria LGPD | Operacional |

### Limitações identificadas na v1.2.0

A análise do fluxo atual revela dois pontos de melhoria de alto impacto para a rotina clínica diária:

**Notificações por e-mail:** O sistema já envia um email ao médico quando um exame chega, mas o conteúdo é genérico. Não há link direto para o exame no Dashboard, não há indicação do status clínico atual, e não há notificação quando o médico responde ao paciente (para registro do médico). O email também não inclui o histórico de exames anteriores do mesmo paciente.

**Visão por paciente no Dashboard:** A lista de exames exibe registros individuais em ordem cronológica inversa, sem agrupamento. Quando um paciente envia múltiplos exames ao longo do tempo, o médico precisa rolar a lista e filtrar manualmente para ver o histórico completo daquele paciente. Não existe uma visão consolidada de "prontuário simplificado" por paciente.

---

## 2. Escopo da Versão 1.3.0

A versão 1.3.0 concentra esforço em **duas frentes de alto impacto** para a produtividade clínica do Dr. Zacher, organizadas em três sprints quinzenais:

| # | Funcionalidade | Sprint | Esforço estimado | Impacto |
|---|---|---|---|---|
| 1 | E-mail enriquecido com link direto para o exame | 1 | Baixo (1–2 dias) | Alto |
| 2 | E-mail de confirmação de resposta ao paciente | 1 | Baixo (1 dia) | Médio |
| 3 | Visão de pacientes no Dashboard (lista agrupada) | 2 | Médio (3–4 dias) | Alto |
| 4 | Página de histórico do paciente | 2 | Médio (2–3 dias) | Alto |
| 5 | Filtros e busca por paciente na lista de exames | 3 | Médio (2–3 dias) | Médio |
| 6 | Templates de resposta rápida | 3 | Médio (2–3 dias) | Médio |

---

## 3. Sprint 1 — Notificações por E-mail Aprimoradas

**Período estimado:** Semanas 1–2  
**Objetivo:** Tornar os emails enviados pelo sistema informativos e acionáveis, permitindo que o médico acesse o exame diretamente a partir da notificação.

### 3.1 E-mail Enriquecido com Link Direto

O email atual notifica o médico da chegada de um exame, mas não inclui um link para abri-lo diretamente no Dashboard. O médico precisa acessar o portal, navegar até a lista de exames e localizar o registro manualmente.

**Comportamento esperado após a melhoria:**

O email enviado ao receber um novo exame passa a incluir:

- Nome completo do paciente e número de telefone
- Tipo e tamanho do arquivo (PDF, JPG ou PNG)
- Botão **"Abrir Exame no Dashboard"** com link direto para `https://examportal-ze9lozzd.manus.space/exams/{id}`
- Histórico resumido: quantos exames anteriores aquele paciente já enviou
- Horário de recebimento no fuso horário de Brasília (America/Sao_Paulo)

**Alterações técnicas necessárias:**

| Arquivo | Alteração |
|---|---|
| `server/examService.ts` | Atualizar `buildEmailHtml()` com novo layout, link direto e histórico do paciente |
| `server/db.ts` | Adicionar `countExamsByPhone(phone)` para contar exames anteriores do paciente |
| `server/routers.ts` | Nenhuma alteração necessária |

**Exemplo do novo template de email:**

```
Dr. Zacher,

João Silva enviou um novo exame via WhatsApp.

  Paciente:    João Silva
  Telefone:    +55 51 99966-5544
  Arquivo:     PDF · 1,2 MB
  Recebido:    sexta-feira, 7 de março de 2026 às 14:32
  Histórico:   3 exames anteriores deste paciente

  [ Abrir Exame no Dashboard → ]

Este é o exame #47 do sistema.
Portal Seguro de Exames · Conformidade LGPD
```

**Critério de aceite:** Email chega ao médico com botão clicável que abre diretamente o exame correto no Dashboard, sem necessidade de navegar pela lista.

---

### 3.2 E-mail de Confirmação de Resposta

Quando o médico envia uma resposta ao paciente pelo Dashboard, o sistema registra o texto no banco mas não envia nenhuma confirmação ao próprio médico. Isso dificulta o acompanhamento das respostas enviadas fora do portal.

**Comportamento esperado após a melhoria:**

Ao clicar em "Enviar Resposta" no Dashboard, além de enviar a mensagem WhatsApp ao paciente, o sistema envia um email de confirmação ao médico com:

- Nome do paciente e número de telefone
- Texto completo da resposta enviada
- Data e hora do envio
- Link para o exame no Dashboard

**Alterações técnicas necessárias:**

| Arquivo | Alteração |
|---|---|
| `server/examService.ts` | Nova função `sendReplyConfirmationEmail(params)` |
| `server/routers.ts` | Chamar `sendReplyConfirmationEmail` no procedimento `exams.replyToPatient` |

**Critério de aceite:** Após enviar uma resposta pelo Dashboard, o médico recebe email de confirmação com o texto da resposta em até 30 segundos.

---

## 4. Sprint 2 — Agrupamento de Exames por Paciente no Dashboard

**Período estimado:** Semanas 3–4  
**Objetivo:** Criar uma visão consolidada por paciente no Dashboard, permitindo ao médico acessar o histórico completo de um paciente em uma única tela.

Esta é a funcionalidade de maior impacto clínico da versão 1.3.0. Atualmente, um paciente que enviou 5 exames ao longo de 3 meses aparece como 5 linhas separadas na lista, sem qualquer agrupamento. A nova visão transforma o portal em um **prontuário simplificado de exames**.

### 4.1 Nova Aba "Pacientes" no Dashboard

Uma nova aba **Pacientes** é adicionada ao menu lateral do painel administrativo, exibindo a lista de todos os pacientes que já enviaram exames, agrupados por número de telefone.

**Layout da lista de pacientes:**

| Coluna | Descrição |
|---|---|
| Nome | Nome do paciente (coletado via WhatsApp) |
| Telefone | Número no formato +55 (51) 9999-9999 |
| Total de exames | Quantidade de exames enviados |
| Último exame | Data do exame mais recente |
| Status | Status clínico do exame mais recente |
| Ação | Botão "Ver Histórico" |

A lista é ordenada por data do último exame (mais recente primeiro) e suporta busca por nome ou telefone.

**Alterações técnicas necessárias:**

| Arquivo | Alteração |
|---|---|
| `server/db.ts` | Nova função `listPatients(limit, offset)` com query agregada |
| `server/db.ts` | Nova função `countPatients()` |
| `server/routers.ts` | Novo router `patients` com procedimentos `list` e `getByPhone` |
| `client/src/pages/Patients.tsx` | Nova página com lista de pacientes |
| `client/src/App.tsx` | Registrar rota `/patients` |
| `client/src/components/DashboardLayout.tsx` | Adicionar item "Pacientes" no menu lateral |

**Query SQL subjacente:**

```sql
SELECT
  ps.phone,
  ps.patientName,
  COUNT(e.id)            AS totalExams,
  MAX(e.createdAt)       AS lastExamAt,
  -- status clínico do exame mais recente
  (SELECT clinicalStatus FROM exams
   WHERE patientPhone = ps.phone
   ORDER BY createdAt DESC LIMIT 1) AS lastClinicalStatus
FROM patient_sessions ps
LEFT JOIN exams e ON e.patientPhone = ps.phone
GROUP BY ps.phone, ps.patientName
ORDER BY lastExamAt DESC;
```

---

### 4.2 Página de Histórico do Paciente

Ao clicar em "Ver Histórico" na lista de pacientes, o médico acessa uma página dedicada ao paciente com:

**Cabeçalho do paciente:**
- Nome completo
- Número de telefone com botão de contato direto via WhatsApp
- Data do primeiro e do último contato
- Total de exames enviados

**Linha do tempo de exames:**

Todos os exames do paciente são exibidos em ordem cronológica (mais recente primeiro), cada um com:
- Data e hora de recebimento
- Tipo e tamanho do arquivo
- Status clínico (badge colorido: Recebido / Em Análise / Concluído)
- Texto da resposta enviada (quando houver)
- Botão "Abrir Exame" para visualizar o arquivo

**Ação rápida:**

Um campo de texto na parte superior da página permite enviar uma mensagem WhatsApp ao paciente diretamente da página de histórico, sem precisar abrir um exame específico.

**Alterações técnicas necessárias:**

| Arquivo | Alteração |
|---|---|
| `server/db.ts` | Nova função `listExamsByPhone(phone, limit, offset)` |
| `server/routers.ts` | Procedimento `patients.getHistory(phone)` |
| `client/src/pages/PatientHistory.tsx` | Nova página de histórico |
| `client/src/App.tsx` | Registrar rota `/patients/:phone` |

**Critério de aceite:** Médico acessa a página de histórico de "João Silva" e visualiza todos os 5 exames enviados por aquele paciente em ordem cronológica, com status e respostas.

---

## 5. Sprint 3 — Produtividade no Atendimento

**Período estimado:** Semanas 5–6  
**Objetivo:** Adicionar ferramentas de agilidade que reduzem o tempo de atendimento por exame.

### 5.1 Filtros e Busca na Lista de Exames

A página de Exames passa a ter uma barra de filtros persistente com os seguintes controles:

| Filtro | Tipo | Valores possíveis |
|---|---|---|
| Busca por paciente | Campo de texto | Nome ou número de telefone |
| Status clínico | Seleção múltipla | Recebido, Em Análise, Concluído |
| Período | Intervalo de datas | Data inicial e final |
| Tipo de arquivo | Seleção | PDF, JPG, PNG |

Os filtros são aplicados em tempo real (debounce de 300ms) e persistidos na URL como query parameters, permitindo que o médico compartilhe ou salve um link com os filtros ativos.

**Alterações técnicas necessárias:**

| Arquivo | Alteração |
|---|---|
| `server/routers.ts` | Procedimento `exams.list` aceita parâmetros opcionais de filtro via Zod |
| `server/db.ts` | Query dinâmica com cláusulas WHERE condicionais usando Drizzle |
| `client/src/pages/Exams.tsx` | Barra de filtros com componentes shadcn/ui (`Input`, `Select`, `DatePicker`) |

---

### 5.2 Templates de Resposta Rápida

Permite cadastrar mensagens pré-definidas para os tipos de resposta mais comuns na prática urológica, como confirmação de normalidade, solicitação de exame complementar ou convocação para retorno.

**Comportamento esperado:**

Na aba "Responder Paciente" do modal de exame, um menu suspenso exibe os templates cadastrados. Ao selecionar um template, o texto é inserido no campo de resposta e pode ser editado antes do envio. Os templates são gerenciados na página de Configurações.

**Templates sugeridos para urologia:**

| Template | Texto |
|---|---|
| Exame normal | "Olá, [Nome]. O Dr. Zacher analisou seu exame e os resultados estão dentro da normalidade. Não há necessidade de retorno imediato. Em caso de dúvidas, entre em contato." |
| Retorno necessário | "Olá, [Nome]. O Dr. Zacher analisou seu exame e gostaria de conversar sobre os resultados. Por favor, agende uma consulta de retorno pelo telefone do consultório." |
| Exame complementar | "Olá, [Nome]. O Dr. Zacher solicitou um exame complementar. Por favor, entre em contato com o consultório para receber a solicitação." |

**Alterações técnicas necessárias:**

| Arquivo | Alteração |
|---|---|
| `drizzle/schema.ts` | Nova tabela `reply_templates` (`id`, `title`, `body`, `createdAt`) |
| `server/routers.ts` | Procedimentos CRUD: `templates.list`, `templates.create`, `templates.update`, `templates.delete` |
| `client/src/pages/Exams.tsx` | Dropdown de templates na aba de resposta |
| `client/src/pages/Settings.tsx` | Seção de gerenciamento de templates com CRUD |

**Critério de aceite:** Médico cadastra 3 templates e os utiliza para responder pacientes em menos de 3 cliques.

---

## 6. Diagrama de Arquitetura da v1.3.0

```
                    ┌─────────────────────────────────────────────┐
                    │          PAINEL ADMINISTRATIVO               │
                    │                                              │
                    │  ┌──────────┐  ┌──────────┐  ┌──────────┐  │
                    │  │Dashboard │  │ Exames   │  │Pacientes │  │
                    │  │(stats +  │  │(lista +  │  │(lista +  │  │  ← NOVO
                    │  │ recentes)│  │ filtros) │  │histórico)│  │
                    │  └──────────┘  └──────────┘  └──────────┘  │
                    │                                              │
                    │  ┌──────────┐  ┌──────────┐                 │
                    │  │  Logs    │  │Configur. │                 │
                    │  │Auditoria │  │(+ templa-│                 │
                    │  │          │  │   tes)   │                 │  ← NOVO
                    │  └──────────┘  └──────────┘                 │
                    └─────────────────────────────────────────────┘
                                        │
                              tRPC (adminProcedure)
                                        │
                    ┌─────────────────────────────────────────────┐
                    │               BACKEND (Express)              │
                    │                                              │
                    │  webhookTwilio.ts   examService.ts           │
                    │  routers.ts         db.ts                    │
                    │  crypto.ts          storage.ts               │
                    └─────────────────────────────────────────────┘
                         │              │              │
                    MySQL/TiDB          S3          Resend/Twilio
                    (exams,         (arquivos     (emails + WhatsApp)
                    patients,       criptogr.)
                    sessions,
                    templates)      ← NOVO: reply_templates
```

---

## 7. Alterações no Schema do Banco de Dados

A versão 1.3.0 requer apenas uma nova tabela no banco. As demais funcionalidades utilizam as tabelas existentes com queries mais elaboradas.

### Nova tabela: `reply_templates`

```typescript
// drizzle/schema.ts
export const replyTemplates = mysqlTable("reply_templates", {
  id: int("id").autoincrement().primaryKey(),
  /** Título exibido no dropdown (ex: "Exame normal") */
  title: varchar("title", { length: 128 }).notNull(),
  /** Texto completo da mensagem */
  body: text("body").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});
```

Após adicionar a tabela ao schema, executar:

```bash
pnpm db:push
```

---

## 8. Novos Procedimentos tRPC

### Router `patients` (novo)

| Procedimento | Tipo | Descrição |
|---|---|---|
| `patients.list` | query (admin) | Lista pacientes agrupados com contagem de exames |
| `patients.getHistory` | query (admin) | Retorna todos os exames de um número de telefone |

### Router `templates` (novo)

| Procedimento | Tipo | Descrição |
|---|---|---|
| `templates.list` | query (admin) | Lista todos os templates cadastrados |
| `templates.create` | mutation (admin) | Cria novo template |
| `templates.update` | mutation (admin) | Atualiza template existente |
| `templates.delete` | mutation (admin) | Remove template |

### Alterações em procedimentos existentes

| Procedimento | Alteração |
|---|---|
| `exams.list` | Aceita parâmetros opcionais: `search`, `clinicalStatus[]`, `dateFrom`, `dateTo`, `mimeType` |
| `exams.replyToPatient` | Chama `sendReplyConfirmationEmail` após enviar a resposta WhatsApp |

---

## 9. Critérios de Aceite Globais para a v1.3.0

Para que a versão 1.3.0 seja considerada concluída, todos os itens abaixo devem ser atendidos:

| Critério | Sprint |
|---|---|
| Email de novo exame inclui link direto para o Dashboard | 1 |
| Email de novo exame inclui histórico de exames anteriores do paciente | 1 |
| Médico recebe email de confirmação ao enviar resposta ao paciente | 1 |
| Aba "Pacientes" exibe lista agrupada com total de exames e último status | 2 |
| Página de histórico exibe todos os exames de um paciente em ordem cronológica | 2 |
| Médico pode enviar mensagem WhatsApp ao paciente diretamente da página de histórico | 2 |
| Lista de exames pode ser filtrada por nome/telefone, status clínico e período | 3 |
| Médico cadastra templates e os utiliza na resposta em menos de 3 cliques | 3 |
| Todos os testes unitários passando (mínimo 18 testes) | Todas |
| TECHNICAL.md e MANUAL_USUARIO.md atualizados | Todas |

---

## 10. Ordem de Implementação Recomendada

A ordem abaixo minimiza o risco de conflitos entre as alterações e garante que cada entrega seja testável de forma independente:

**Semana 1:**
1. Atualizar `buildEmailHtml()` em `examService.ts` com link direto e histórico do paciente
2. Adicionar `countExamsByPhone()` em `db.ts`
3. Testar email com exame real

**Semana 2:**
4. Implementar `sendReplyConfirmationEmail()` em `examService.ts`
5. Integrar ao procedimento `exams.replyToPatient` em `routers.ts`
6. Testar fluxo completo de resposta

**Semana 3:**
7. Adicionar `listPatients()` e `countPatients()` em `db.ts`
8. Criar router `patients` em `routers.ts`
9. Criar página `Patients.tsx` e registrar rota
10. Adicionar item "Pacientes" no menu lateral

**Semana 4:**
11. Adicionar `listExamsByPhone()` em `db.ts`
12. Criar página `PatientHistory.tsx` e registrar rota `/patients/:phone`
13. Testar navegação e exibição do histórico

**Semana 5:**
14. Atualizar `exams.list` em `routers.ts` com parâmetros de filtro
15. Atualizar query em `db.ts` com WHERE dinâmico
16. Implementar barra de filtros em `Exams.tsx`

**Semana 6:**
17. Adicionar tabela `reply_templates` ao schema e executar `pnpm db:push`
18. Criar router `templates` em `routers.ts`
19. Integrar dropdown de templates em `Exams.tsx`
20. Adicionar seção de templates em `Settings.tsx`
21. Atualizar documentação e publicar v1.3.0

---

## 11. Backlog para Versões Futuras

Os itens abaixo foram identificados como relevantes mas demandam maior esforço de arquitetura e estão reservados para versões posteriores à 1.3.0:

| Funcionalidade | Justificativa para Backlog |
|---|---|
| Exportação de relatório mensal (CSV/PDF) | Requer biblioteca de geração de documentos e UI de seleção de período |
| Dashboard com gráficos de tendência (volume diário) | Requer queries agregadas por data e biblioteca de gráficos (Recharts) |
| Suporte a múltiplos arquivos por conversa (agrupamento temporal) | Requer refatoração do schema com tabela `exam_files` (relação 1:N) |
| Template de mensagem aprovado pelo Meta (fora da janela 24h) | Requer processo de aprovação no Meta Business Manager |
| Múltiplos médicos / especialidades | Requer refatoração do schema e roteamento do webhook |
| Agendamento de consulta via WhatsApp | Expansão significativa de escopo; requer integração com agenda |

---

*Documento elaborado pelo Manus AI em março de 2026. Revisar e ajustar prazos conforme disponibilidade do Dr. Leonardo Zacher para validação de cada sprint.*
