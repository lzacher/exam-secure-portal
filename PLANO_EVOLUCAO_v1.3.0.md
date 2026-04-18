# Plano de Evolução — Portal Seguro de Exames v1.3.0

**Documento:** Plano de Desenvolvimento  
**Versão alvo:** 1.3.0  
**Versão atual em produção:** 1.2.0 (checkpoint `16db45eb`)  
**Elaborado em:** Abril de 2026  
**Portal:** [https://examportal-ze9lozzd.manus.space](https://examportal-ze9lozzd.manus.space)  
**Repositório:** [github.com/lzacher/exam-secure-portal](https://github.com/lzacher/exam-secure-portal)

---

## 1. Definição de Escopo do Sistema

### O que este sistema É

O Portal Seguro de Exames é um **canal seguro de transmissão de documentos médicos** entre paciente e médico assistente. Seu único propósito é oferecer uma forma protegida, criptografada e rastreável para que o paciente envie arquivos de exames (PDF, JPG, PNG) ao consultório via WhatsApp, e para que o médico os acesse, avalie e responda com orientações.

O fluxo completo é:

```
Paciente envia exame via WhatsApp
        ↓
Sistema recebe, criptografa (AES-256-GCM) e armazena temporariamente no S3
        ↓
Médico acessa o painel, visualiza o exame, registra a conduta no prontuário oficial
        ↓
Médico responde ao paciente via painel (mensagem WhatsApp)
        ↓
Sistema marca o exame como "Concluído" e agenda deleção do arquivo S3
        ↓
Arquivo deletado — metadados de auditoria preservados no banco
```

### O que este sistema NÃO É

Este sistema **não é um prontuário eletrônico** e não substitui o software de prontuário já utilizado pelo Dr. Zacher. O registro clínico das condutas, diagnósticos e evoluções permanece exclusivamente no prontuário oficial, conforme exigido pela Resolução CFM 1.821/2007.

### Implicação legal desta definição

Por ser um canal de transmissão temporária — e não um repositório de prontuário — o arquivo digital do exame não está sujeito ao prazo de guarda de 20 anos estabelecido pelo CFM para prontuários. O dado sensível (arquivo do exame) pode ser deletado após a conclusão do atendimento, desde que o registro do atendimento (data, paciente, conduta, resposta enviada) seja preservado no prontuário oficial e nos logs de auditoria do sistema.

Esta interpretação está alinhada com o **princípio de minimização de dados** da LGPD (Art. 6º, III), que determina que os dados pessoais devem ser limitados ao mínimo necessário para a finalidade do tratamento.

---

## 2. Estado Atual do Sistema (v1.2.0)

O sistema está em plena operação em produção com as seguintes funcionalidades consolidadas:

| Funcionalidade | Status |
|---|---|
| Recebimento de exames via WhatsApp (+55 51 9964-6586) | Operacional |
| Criptografia AES-256-GCM dos arquivos | Operacional |
| Armazenamento temporário no S3 | Operacional |
| Envio de e-mail ao médico via Resend (com ou sem anexo) | Operacional |
| Notificação push ao médico | Operacional |
| Coleta do nome do paciente na primeira conversa | Operacional |
| Painel administrativo (Dashboard, Exames, Logs, Configurações) | Operacional |
| Resposta ao paciente via WhatsApp pelo painel | Operacional |
| Status clínico do exame (Recebido / Em Análise / Concluído) | Operacional |
| Logs de auditoria LGPD | Operacional |

### Limitações identificadas na v1.2.0

Três pontos de melhoria foram identificados com base no uso em produção:

**Notificações por e-mail:** O e-mail enviado ao médico quando um exame chega é genérico e não inclui link direto para o exame no painel. O médico precisa acessar o portal, navegar até a lista e localizar o registro manualmente.

**Ausência de deleção pós-conclusão:** Exames marcados como "Concluído" permanecem indefinidamente no S3, acumulando arquivos que não têm mais utilidade operacional e que representam um risco de exposição desnecessário de dados sensíveis.

**Visão fragmentada por paciente:** A lista de exames exibe registros individuais sem agrupamento. Pacientes com múltiplos exames aparecem como linhas separadas, sem visão consolidada do histórico de interações.

---

## 3. Requisitos de Infraestrutura Revisados

Com a definição de que os arquivos são **temporários** (deletados após conclusão), o perfil de armazenamento muda significativamente:

| Recurso | Sem deleção | Com deleção pós-conclusão |
|---|---|---|
| Armazenamento S3 | Cresce indefinidamente | Máximo de poucos MB simultâneos |
| Armazenamento em disco | Logs + banco | Logs + banco (sem crescimento por exames) |
| RAM necessária | 1 GB | 1 GB (sem alteração) |
| CPU necessária | 1 vCPU | 1 vCPU (sem alteração) |

### Configuração mínima validada para VPS

| Componente | Mínimo | Recomendado |
|---|---|---|
| CPU | 1 vCPU | 2 vCPU |
| RAM | 1 GB | 2 GB |
| Armazenamento SSD | 20 GB | 40 GB |
| Transferência mensal | 1 GB | 5 GB |
| Uptime | 24/7 obrigatório | 24/7 obrigatório |

### Oracle Cloud Free Tier — Viabilidade

Com a deleção pós-conclusão, o Oracle Cloud Free Tier torna-se uma opção ainda mais viável:

| Recurso Oracle Free | Disponível | Necessário |
|---|---|---|
| VM AMD x86 (1 vCPU / 1 GB RAM) | 2 instâncias | 1 instância |
| VM ARM Ampere A1 (até 4 OCPU / 24 GB RAM) | 1 instância flexível | 1 instância (1 OCPU / 1 GB) |
| Object Storage | 20 GB | < 50 MB simultâneos |
| Transferência de saída | 10 TB/mês | < 1 GB/mês |
| IP público fixo | 2 IPs | 1 IP |

**A VM ARM Ampere A1 com 1 OCPU e 1 GB RAM é a configuração recomendada** para o Oracle Cloud Free Tier — mais estável que a AMD x86 e com recursos idênticos ao mínimo necessário. É possível expandir para 2 OCPU / 4 GB RAM sem custo adicional dentro do pool gratuito.

**Risco a gerenciar:** A Oracle pode recuperar instâncias consideradas ociosas. Mitigação: configurar um cron job de health-check a cada 5 minutos e manter backup semanal automatizado do banco de dados.

---

## 4. Escopo da Versão 1.3.0

A versão 1.3.0 concentra esforço em **três frentes** alinhadas com a definição de escopo revisada:

| # | Funcionalidade | Sprint | Esforço estimado | Impacto |
|---|---|---|---|---|
| 1 | E-mail enriquecido com link direto para o exame | 1 | Baixo (1–2 dias) | Alto |
| 2 | E-mail de confirmação de resposta ao paciente | 1 | Baixo (1 dia) | Médio |
| **3** | **Deleção híbrida pós-conclusão (arquivo S3 + metadados preservados)** | **1** | **Baixo (1–2 dias)** | **Alto** |
| 4 | Visão de pacientes no painel (lista agrupada) | 2 | Médio (3–4 dias) | Alto |
| 5 | Página de histórico do paciente | 2 | Médio (2–3 dias) | Alto |
| 6 | Filtros e busca por paciente na lista de exames | 3 | Médio (2–3 dias) | Médio |
| 7 | Templates de resposta rápida | 3 | Médio (2–3 dias) | Médio |

---

## 5. Sprint 1 — Notificações Aprimoradas e Ciclo de Vida do Exame

**Período estimado:** Semanas 1–2  
**Objetivo:** Tornar o e-mail acionável e implementar o ciclo de vida completo do exame, incluindo a deleção segura do arquivo após a conclusão.

### 5.1 E-mail Enriquecido com Link Direto

O e-mail enviado ao médico quando um exame chega passa a incluir um botão **"Abrir Exame no Painel"** com link direto para `https://examportal-ze9lozzd.manus.space/exams/{id}`, além do nome do paciente, tipo e tamanho do arquivo, horário de recebimento (fuso Brasília) e contagem de exames anteriores do mesmo paciente.

**Alterações técnicas:**

| Arquivo | Alteração |
|---|---|
| `server/examService.ts` | Atualizar `buildEmailHtml()` com novo layout e link direto |
| `server/db.ts` | Adicionar `countExamsByPhone(phone)` |

**Critério de aceite:** E-mail chega com botão clicável que abre diretamente o exame correto no painel.

---

### 5.2 E-mail de Confirmação de Resposta

Ao enviar uma resposta ao paciente pelo painel, o sistema envia um e-mail de confirmação ao médico com o texto completo da resposta, data/hora e link para o exame.

**Alterações técnicas:**

| Arquivo | Alteração |
|---|---|
| `server/examService.ts` | Nova função `sendReplyConfirmationEmail(params)` |
| `server/routers.ts` | Chamar `sendReplyConfirmationEmail` no procedimento `exams.replyToPatient` |

**Critério de aceite:** Médico recebe e-mail de confirmação com o texto da resposta em até 30 segundos após o envio.

---

### 5.3 Deleção Híbrida Pós-Conclusão

Esta é a funcionalidade central da v1.3.0 em termos de conformidade com o escopo do sistema. Quando o médico marca um exame como "Concluído" (após responder ao paciente), o sistema executa a **deleção híbrida**:

**O que é deletado:**
- Arquivo criptografado no S3 (`s3Key`)
- Chave de criptografia associada (`encryptionIv`, `encryptionTag`)

**O que é preservado no banco (para auditoria LGPD):**
- ID do exame
- Nome e telefone do paciente
- Data e hora de recebimento
- Tipo e tamanho do arquivo (metadados, não o conteúdo)
- Status clínico final ("Concluído")
- Texto da resposta enviada ao paciente
- Data e hora da resposta
- Log de auditoria completo

**Comportamento na interface:**

Quando o médico abre um exame já concluído e com arquivo deletado, o painel exibe:

> *"Arquivo removido em [data] conforme política de minimização de dados (LGPD Art. 6º, III). O registro de atendimento está preservado nos logs de auditoria."*

**Modos de deleção disponíveis (configurável em Configurações):**

| Modo | Comportamento |
|---|---|
| **Manual** | Botão "Concluir e Remover Arquivo" no modal do exame; disponível apenas quando status clínico = "Concluído" |
| **Automático** | Cron job diário que deleta arquivos S3 de exames com status "Concluído" há mais de N dias (padrão: 7 dias; configurável de 1 a 30 dias) |

**Alterações técnicas:**

| Arquivo | Alteração |
|---|---|
| `drizzle/schema.ts` | Adicionar colunas `deletedAt` (timestamp) e `deleteReason` (varchar) em `exams` |
| `server/db.ts` | Nova função `deleteExamFile(examId)` — remove S3, limpa `s3Key`, `encryptionIv`, `encryptionTag`, registra `deletedAt` |
| `server/routers.ts` | Procedimento `exams.deleteFile(id)` (manual) e `exams.runCleanup()` (cron) |
| `server/cron.ts` | Novo arquivo: cron job diário às 03:00 para deleção automática |
| `client/src/pages/Exams.tsx` | Botão "Concluir e Remover Arquivo" no modal; indicador visual de arquivo removido |
| `client/src/pages/Settings.tsx` | Configuração do prazo de deleção automática (1–30 dias) e toggle on/off |

**Critério de aceite:** Exame marcado como "Concluído" tem o arquivo S3 deletado (manual ou automaticamente), o registro de auditoria permanece íntegro, e o painel exibe a mensagem de arquivo removido ao tentar visualizar.

---

## 6. Sprint 2 — Visão por Paciente

**Período estimado:** Semanas 3–4  
**Objetivo:** Criar visão consolidada por paciente, permitindo ao médico acompanhar o histórico de interações com cada paciente em uma única tela.

Esta visão é especialmente útil para pacientes com exames recorrentes (acompanhamento de tratamento), onde o médico precisa comparar resultados ao longo do tempo antes de registrar a conduta no prontuário oficial.

### 6.1 Nova Aba "Pacientes" no Painel

Uma nova aba **Pacientes** é adicionada ao menu lateral, exibindo a lista de todos os pacientes que já enviaram exames, agrupados por número de telefone.

| Coluna | Descrição |
|---|---|
| Nome | Nome coletado via WhatsApp |
| Telefone | Número formatado (+55 51 9999-9999) |
| Total de exames | Quantidade total enviada |
| Pendentes | Exames sem status "Concluído" |
| Último contato | Data do exame mais recente |
| Ação | Botão "Ver Histórico" |

**Alterações técnicas:**

| Arquivo | Alteração |
|---|---|
| `server/db.ts` | Nova função `listPatients(limit, offset)` com query agregada |
| `server/routers.ts` | Novo router `patients` com procedimentos `list` e `getHistory` |
| `client/src/pages/Patients.tsx` | Nova página com lista de pacientes e busca |
| `client/src/App.tsx` | Registrar rota `/patients` |
| `client/src/components/DashboardLayout.tsx` | Adicionar item "Pacientes" no menu lateral |

---

### 6.2 Página de Histórico do Paciente

Ao clicar em "Ver Histórico", o médico acessa uma página com:

- **Cabeçalho:** nome, telefone, data do primeiro e último contato, total de exames
- **Linha do tempo:** todos os exames em ordem cronológica, com status, resposta enviada e indicador de arquivo disponível ou removido
- **Ação rápida:** campo para enviar mensagem WhatsApp diretamente da página de histórico

**Alterações técnicas:**

| Arquivo | Alteração |
|---|---|
| `server/db.ts` | Nova função `listExamsByPhone(phone, limit, offset)` |
| `client/src/pages/PatientHistory.tsx` | Nova página de histórico |
| `client/src/App.tsx` | Registrar rota `/patients/:phone` |

**Critério de aceite:** Médico acessa o histórico de um paciente e visualiza todos os exames com status, resposta enviada e indicação de arquivo disponível ou removido.

---

## 7. Sprint 3 — Produtividade no Atendimento

**Período estimado:** Semanas 5–6  
**Objetivo:** Ferramentas de agilidade para reduzir o tempo de atendimento por exame.

### 7.1 Filtros e Busca na Lista de Exames

Barra de filtros persistente na página de Exames com busca por nome/telefone, filtro por status clínico, intervalo de datas e tipo de arquivo. Filtros persistidos na URL como query parameters.

### 7.2 Templates de Resposta Rápida

Mensagens pré-definidas para os tipos de resposta mais comuns na prática urológica. Gerenciadas em Configurações, utilizadas com dropdown na aba de resposta do modal de exame.

**Templates sugeridos:**

| Template | Texto |
|---|---|
| Exame normal | "Olá, [Nome]. O Dr. Zacher analisou seu exame e os resultados estão dentro da normalidade. Em caso de dúvidas, entre em contato." |
| Retorno necessário | "Olá, [Nome]. O Dr. Zacher gostaria de conversar sobre os resultados. Por favor, agende uma consulta de retorno." |
| Exame complementar | "Olá, [Nome]. O Dr. Zacher solicitou um exame complementar. Entre em contato com o consultório para receber a solicitação." |

**Alterações técnicas (ambas as funcionalidades):**

| Arquivo | Alteração |
|---|---|
| `drizzle/schema.ts` | Nova tabela `reply_templates` (`id`, `title`, `body`, `createdAt`) |
| `server/routers.ts` | Filtros em `exams.list`; CRUD de `templates.*` |
| `server/db.ts` | Query dinâmica com WHERE condicional; helpers de templates |
| `client/src/pages/Exams.tsx` | Barra de filtros + dropdown de templates |
| `client/src/pages/Settings.tsx` | Seção de gerenciamento de templates |

---

## 8. Ciclo de Vida Completo do Exame (v1.3.0)

```
[1] RECEBIMENTO
    Paciente envia arquivo via WhatsApp
    → Sistema cria registro no banco (status: "received")
    → Arquivo criptografado e salvo no S3
    → E-mail com link direto enviado ao médico

[2] AVALIAÇÃO
    Médico abre o exame no painel
    → Status atualizado para "in_analysis"
    → Médico visualiza o arquivo descriptografado
    → Médico registra conduta no prontuário oficial (fora deste sistema)

[3] CONCLUSÃO
    Médico responde ao paciente pelo painel
    → Mensagem WhatsApp enviada ao paciente
    → E-mail de confirmação enviado ao médico
    → Status atualizado para "concluded"
    → Registro de auditoria: data, resposta, médico

[4] DELEÇÃO HÍBRIDA
    Manual: médico clica em "Concluir e Remover Arquivo"
    Automática: cron job após N dias configurados
    → Arquivo deletado do S3
    → s3Key, encryptionIv, encryptionTag removidos do banco
    → deletedAt registrado
    → Metadados de auditoria PRESERVADOS
```

---

## 9. Alterações no Schema do Banco de Dados

### Tabela `exams` — novas colunas

```typescript
// drizzle/schema.ts — adicionar em exams
deletedAt:    timestamp("deletedAt"),          // data da deleção do arquivo S3
deleteReason: varchar("deleteReason", { length: 64 }), // "manual" | "auto_cleanup"
```

### Nova tabela `reply_templates`

```typescript
export const replyTemplates = mysqlTable("reply_templates", {
  id:        int("id").autoincrement().primaryKey(),
  title:     varchar("title", { length: 128 }).notNull(),
  body:      text("body").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});
```

Após as alterações, executar:

```bash
pnpm db:push
```

---

## 10. Novos Procedimentos tRPC

| Procedimento | Tipo | Descrição |
|---|---|---|
| `exams.deleteFile` | mutation (admin) | Deleta arquivo S3 de um exame específico |
| `exams.runCleanup` | mutation (admin) | Executa limpeza manual de todos os exames concluídos elegíveis |
| `patients.list` | query (admin) | Lista pacientes agrupados com contagem de exames |
| `patients.getHistory` | query (admin) | Retorna todos os exames de um número de telefone |
| `templates.list` | query (admin) | Lista todos os templates cadastrados |
| `templates.create` | mutation (admin) | Cria novo template |
| `templates.update` | mutation (admin) | Atualiza template existente |
| `templates.delete` | mutation (admin) | Remove template |

---

## 11. Critérios de Aceite Globais para a v1.3.0

| Critério | Sprint |
|---|---|
| E-mail de novo exame inclui link direto para o painel | 1 |
| Médico recebe e-mail de confirmação ao enviar resposta | 1 |
| Arquivo S3 deletado após conclusão (manual ou automático) | 1 |
| Metadados de auditoria preservados após deleção | 1 |
| Painel exibe mensagem informativa para exames com arquivo removido | 1 |
| Aba "Pacientes" exibe lista agrupada com exames pendentes destacados | 2 |
| Página de histórico exibe linha do tempo completa com status de arquivo | 2 |
| Lista de exames filtrável por nome, status e período | 3 |
| Templates de resposta rápida funcionando em menos de 3 cliques | 3 |
| Todos os testes unitários passando (mínimo 20 testes) | Todas |
| TECHNICAL.md e MANUAL_USUARIO.md atualizados | Todas |

---

## 12. Ordem de Implementação Recomendada

**Semana 1 — E-mail e Deleção:**
1. Adicionar `countExamsByPhone()` em `db.ts`
2. Atualizar `buildEmailHtml()` com link direto e histórico
3. Implementar `sendReplyConfirmationEmail()` e integrar ao `replyToPatient`
4. Adicionar colunas `deletedAt` e `deleteReason` ao schema + `pnpm db:push`
5. Implementar `deleteExamFile()` em `db.ts`
6. Criar procedimento `exams.deleteFile` em `routers.ts`
7. Adicionar botão "Concluir e Remover Arquivo" no modal de exame

**Semana 2 — Cron e Configurações:**
8. Criar `server/cron.ts` com job diário de limpeza automática
9. Adicionar configuração de prazo de deleção em `Settings.tsx`
10. Testar ciclo completo: recebimento → avaliação → resposta → deleção

**Semana 3 — Pacientes:**
11. Implementar `listPatients()` e `listExamsByPhone()` em `db.ts`
12. Criar router `patients` em `routers.ts`
13. Criar páginas `Patients.tsx` e `PatientHistory.tsx`
14. Registrar rotas e adicionar item no menu lateral

**Semana 4 — Validação da Sprint 2:**
15. Testar navegação e exibição do histórico com exames deletados e não deletados
16. Ajustes de UX e responsividade

**Semana 5 — Filtros:**
17. Atualizar `exams.list` com parâmetros de filtro opcionais
18. Implementar query dinâmica em `db.ts`
19. Implementar barra de filtros em `Exams.tsx`

**Semana 6 — Templates e Publicação:**
20. Adicionar tabela `reply_templates` ao schema + `pnpm db:push`
21. Criar router `templates` com CRUD
22. Integrar dropdown em `Exams.tsx` e seção em `Settings.tsx`
23. Atualizar documentação (`TECHNICAL.md`, `MANUAL_USUARIO.md`)
24. Publicar v1.3.0

---

## 13. Backlog para Versões Futuras

| Funcionalidade | Justificativa |
|---|---|
| Exportação de relatório de auditoria (CSV/PDF) | Útil para auditorias LGPD; requer biblioteca de geração de documentos |
| Dashboard com gráficos de volume mensal | Visibilidade analítica; requer Recharts e queries agregadas |
| Suporte a múltiplos arquivos por conversa | Requer refatoração do schema com tabela `exam_files` (1:N) |
| Template Meta aprovado (fora da janela 24h) | Requer aprovação no Meta Business Manager |
| Múltiplos médicos / especialidades | Requer refatoração do schema e roteamento do webhook |

---

*Documento elaborado pelo Manus AI em abril de 2026. Revisar e ajustar prazos conforme disponibilidade do Dr. Leonardo Zacher para validação de cada sprint.*
