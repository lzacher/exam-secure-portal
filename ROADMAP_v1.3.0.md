# Roadmap de Implementação — Portal Seguro de Exames v1.3.0

**Documento:** Cronograma de Desenvolvimento  
**Versão alvo:** 1.3.0  
**Versão atual:** 1.2.0 (publicada em 23/02/2026)  
**Elaborado em:** 23/02/2026  
**Responsável:** Dr. Leonardo Zacher  
**Portal:** [https://examportal-ze9lozzd.manus.space](https://examportal-ze9lozzd.manus.space)

---

## Visão Geral

A versão 1.3.0 tem como objetivo principal **transformar o sistema de um protótipo de sandbox em uma ferramenta clínica de produção**, com identidade profissional, experiência aprimorada para o paciente e maior produtividade no atendimento médico. O escopo foi definido com base no fluxo validado em 23/02/2026 e nas limitações identificadas durante os testes.

O cronograma está organizado em **quatro sprints quinzenais**, totalizando aproximadamente **oito semanas** de desenvolvimento. Cada sprint é independente e entrega valor incremental ao sistema, permitindo que funcionalidades sejam publicadas progressivamente sem aguardar a conclusão de todo o escopo.

---

## Escopo da Versão 1.3.0

Os onze itens propostos foram priorizados em quatro grupos, conforme a matriz de impacto versus esforço de implementação:

| # | Funcionalidade | Grupo | Sprint |
|---|---|---|---|
| 1 | WhatsApp Business de produção | Infraestrutura | 1 |
| 2 | Domínio de email verificado | Infraestrutura | 1 |
| 3 | Identificação do paciente pelo nome | Experiência do Paciente | 2 |
| 4 | Confirmação de leitura ao paciente | Experiência do Paciente | 2 |
| 5 | Respostas rápidas (templates) | Experiência do Médico | 3 |
| 6 | Filtros e busca na lista de exames | Experiência do Médico | 3 |
| 7 | Suporte a múltiplos arquivos por conversa | Experiência do Paciente | 3 |
| 8 | Exportação de relatório (CSV/PDF) | Conformidade | 4 |
| 9 | Dashboard com gráficos de tendência | Analítico | 4 |
| 10 | Múltiplos médicos / especialidades | Escala | Backlog |
| 11 | Agendamento de consulta via WhatsApp | Expansão | Backlog |

---

## Sprint 1 — Infraestrutura de Produção

**Período:** Semanas 1–2  
**Objetivo:** Eliminar dependências do ambiente de sandbox e estabelecer identidade profissional do sistema.

Esta sprint não envolve desenvolvimento de código, mas sim configurações externas nos serviços Twilio e Resend. É o pré-requisito para que o sistema possa ser utilizado com pacientes reais sem instruções adicionais de ativação.

### Tarefa 1.1 — Migração para WhatsApp Business de Produção

A migração do sandbox Twilio para um número WhatsApp Business próprio elimina a necessidade de os pacientes enviarem o código `join noon-store` antes de usar o sistema. Com um número de produção aprovado, qualquer paciente pode enviar exames diretamente ao número do consultório.

**Passos de configuração:**

| Passo | Ação | Onde |
|---|---|---|
| 1 | Acessar o Console Twilio | [console.twilio.com](https://console.twilio.com) |
| 2 | Navegar até Messaging → Senders → WhatsApp Senders | Console Twilio |
| 3 | Clicar em "Request Access" e informar o número +55 51 99964-6586 | Console Twilio |
| 4 | Aguardar aprovação do Meta (2–5 dias úteis) | Email de confirmação |
| 5 | Após aprovação, configurar o webhook do novo número | Console Twilio → Sandbox settings |
| 6 | URL do webhook: `https://examportal-ze9lozzd.manus.space/api/webhook/twilio` | — |
| 7 | Atualizar a variável `TWILIO_WHATSAPP_FROM` no Manus Secrets | Manus → Settings → Secrets |

> **Atenção:** O processo de aprovação do Meta para WhatsApp Business pode levar de 2 a 10 dias úteis. Recomenda-se iniciar esta tarefa na primeira semana para não bloquear as demais sprints.

**Critério de aceite:** Paciente envia PDF para o número +55 51 99964-6586 sem nenhum código de ativação e recebe a confirmação automática do sistema.

---

### Tarefa 1.2 — Domínio de Email Verificado no Resend

A configuração de um domínio verificado substitui o remetente `onboarding@resend.dev` (que exibe "Manus Team" como remetente) por um email profissional do consultório, como `exames@drzacher.com.br`.

**Passos de configuração:**

| Passo | Ação | Onde |
|---|---|---|
| 1 | Acessar o painel do Resend | [resend.com/domains](https://resend.com/domains) |
| 2 | Clicar em "Add Domain" e informar o domínio | Painel Resend |
| 3 | Copiar os registros DNS (TXT, MX, DKIM) fornecidos pelo Resend | Painel Resend |
| 4 | Adicionar os registros DNS no painel do provedor de domínio | Registro.br / GoDaddy / Cloudflare |
| 5 | Aguardar propagação DNS (até 48 horas) | — |
| 6 | Confirmar verificação no painel do Resend | Painel Resend |
| 7 | No portal, acessar Configurações e atualizar o campo "Email Remetente" | Dashboard → Configurações |

**Critério de aceite:** Email de notificação de novo exame chega ao médico com remetente `exames@[dominio].com.br` e nome do consultório.

---

## Sprint 2 — Experiência do Paciente

**Período:** Semanas 3–4  
**Objetivo:** Personalizar a comunicação com o paciente e tornar o fluxo mais humano e informativo.

Esta sprint envolve desenvolvimento de código no backend (`webhookTwilio.ts`, `examService.ts`) e no banco de dados (`drizzle/schema.ts`).

### Tarefa 2.1 — Identificação do Paciente pelo Nome

Atualmente o sistema usa o número de telefone como identificador do paciente em todas as telas. Esta funcionalidade adiciona um fluxo de coleta de nome na primeira interação.

**Comportamento esperado:**

Quando um número de telefone envia uma mensagem pela primeira vez (sem histórico no banco), o sistema responde: *"Olá! Para enviar seu exame, por favor informe primeiro seu nome completo."* O paciente responde com o nome, que é salvo no banco. Nas interações seguintes, o sistema reconhece o número e aceita diretamente o arquivo do exame.

**Alterações técnicas necessárias:**

| Arquivo | Alteração |
|---|---|
| `drizzle/schema.ts` | Adicionar tabela `patients` com `phone`, `name`, `firstContactAt` |
| `server/webhookTwilio.ts` | Lógica de estado: verificar se número já tem nome cadastrado |
| `server/db.ts` | Funções `getPatientByPhone()`, `createPatient()`, `updatePatientName()` |
| `client/src/pages/Exams.tsx` | Exibir nome do paciente na lista e no modal de detalhes |

**Critério de aceite:** Dashboard exibe nome do paciente (ex: "João Silva") em vez do número `whatsapp:+5551999668843`.

---

### Tarefa 2.2 — Confirmação de Leitura ao Paciente

Quando o médico abre o modal de detalhes de um exame no painel pela primeira vez, o sistema envia automaticamente uma mensagem ao paciente via WhatsApp informando que o exame foi recebido e está sendo analisado.

**Comportamento esperado:**

Ao clicar em um exame na lista (primeira visualização), o paciente recebe: *"Olá, [Nome]! O Dr. Zacher recebeu seu exame e está realizando a análise. Em breve você receberá o resultado."*

**Alterações técnicas necessárias:**

| Arquivo | Alteração |
|---|---|
| `drizzle/schema.ts` | Adicionar coluna `viewedAt` em `exams` |
| `server/routers.ts` | Procedimento `exams.getById` envia mensagem Twilio se `viewedAt` for nulo |
| `server/db.ts` | Atualizar `viewedAt` ao primeiro acesso |

**Critério de aceite:** Paciente recebe mensagem de confirmação de leitura uma única vez, quando o médico abre o exame pela primeira vez.

---

## Sprint 3 — Experiência do Médico

**Período:** Semanas 5–6  
**Objetivo:** Aumentar a produtividade do médico no atendimento diário com ferramentas de agilidade e organização.

### Tarefa 3.1 — Respostas Rápidas (Templates)

Permite cadastrar mensagens pré-definidas que podem ser enviadas ao paciente com um único clique, eliminando a necessidade de digitar respostas repetitivas.

**Comportamento esperado:**

Na aba "Responder Paciente" do Gerenciador de Exames, um menu suspenso exibe os templates cadastrados (ex: "Exame dentro da normalidade", "Necessário exame complementar", "Agende retorno em 30 dias"). Ao selecionar um template, o texto é inserido automaticamente no campo de resposta, podendo ser editado antes do envio.

**Alterações técnicas necessárias:**

| Arquivo | Alteração |
|---|---|
| `drizzle/schema.ts` | Nova tabela `reply_templates` com `id`, `title`, `body`, `createdAt` |
| `server/routers.ts` | Procedimentos CRUD: `templates.list`, `templates.create`, `templates.update`, `templates.delete` |
| `client/src/pages/Exams.tsx` | Dropdown de templates na aba de resposta |
| `client/src/pages/Settings.tsx` | Seção de gerenciamento de templates |

**Critério de aceite:** Médico cadastra 3 templates em Configurações e os utiliza na aba de resposta do Gerenciador de Exames.

---

### Tarefa 3.2 — Filtros e Busca na Lista de Exames

Adiciona controles de filtragem e busca à página de Exames, que atualmente exibe todos os registros sem possibilidade de refinamento.

**Filtros disponíveis:**

| Filtro | Tipo | Valores |
|---|---|---|
| Status clínico | Seleção múltipla | Recebido, Em Análise, Concluído |
| Status do sistema | Seleção múltipla | Enviado, Erro, Processando |
| Período | Intervalo de datas | Data inicial e final |
| Tipo de arquivo | Seleção | PDF, JPG, PNG |
| Busca por paciente | Texto livre | Nome ou número de telefone |

**Alterações técnicas necessárias:**

| Arquivo | Alteração |
|---|---|
| `server/routers.ts` | Procedimento `exams.list` aceita parâmetros de filtro via Zod |
| `server/db.ts` | Query dinâmica com cláusulas WHERE condicionais |
| `client/src/pages/Exams.tsx` | Barra de filtros com componentes shadcn/ui |

**Critério de aceite:** Médico filtra exames por "Status Clínico = Em Análise" e visualiza apenas os exames pendentes de resposta.

---

### Tarefa 3.3 — Suporte a Múltiplos Arquivos por Conversa

Atualmente, cada arquivo enviado pelo paciente gera um registro separado na tabela `exams`. Esta funcionalidade agrupa arquivos enviados pelo mesmo número em uma janela de 5 minutos como um único "caso clínico".

**Comportamento esperado:**

Se o paciente enviar três arquivos em sequência (ex: hemograma, raio-X e eletrocardiograma), o sistema cria um único registro de exame com múltiplos arquivos associados, exibindo-os juntos no Gerenciador de Exames.

**Alterações técnicas necessárias:**

| Arquivo | Alteração |
|---|---|
| `drizzle/schema.ts` | Nova tabela `exam_files` (relação 1:N com `exams`) |
| `server/webhookTwilio.ts` | Verificar exame recente (< 5 min) do mesmo número antes de criar novo |
| `server/examService.ts` | Suporte a múltiplos arquivos por exame |
| `client/src/pages/Exams.tsx` | Exibir lista de arquivos no modal de detalhes |

**Critério de aceite:** Três arquivos enviados em sequência pelo mesmo paciente aparecem agrupados como um único exame no Dashboard.

---

## Sprint 4 — Conformidade e Analítico

**Período:** Semanas 7–8  
**Objetivo:** Adicionar ferramentas de relatório para fins administrativos e de auditoria LGPD, e visibilidade analítica do volume de atendimentos.

### Tarefa 4.1 — Exportação de Relatório (CSV/PDF)

Permite exportar a lista de exames com os filtros ativos em formato CSV (para análise em planilhas) ou PDF (para arquivamento e auditoria).

**Comportamento esperado:**

Na página de Exames, um botão "Exportar" abre um modal com opções de formato (CSV ou PDF) e intervalo de datas. O arquivo gerado contém: ID, paciente, tipo, tamanho, status clínico, status do sistema, data de recebimento e data de resposta.

**Alterações técnicas necessárias:**

| Arquivo | Alteração |
|---|---|
| `server/routers.ts` | Procedimento `exams.export` retorna dados formatados |
| `client/src/pages/Exams.tsx` | Botão de exportação com modal de opções |
| `package.json` | Adicionar dependência `papaparse` (CSV) ou `jspdf` (PDF) |

**Critério de aceite:** Médico exporta relatório mensal em CSV com todos os exames de fevereiro de 2026.

---

### Tarefa 4.2 — Dashboard com Gráficos de Tendência

Adiciona visualizações gráficas ao Dashboard para acompanhar o volume de atendimentos ao longo do tempo.

**Gráficos propostos:**

| Gráfico | Tipo | Descrição |
|---|---|---|
| Exames por dia (últimos 30 dias) | Linha | Volume diário de exames recebidos |
| Distribuição por status clínico | Rosca | Proporção de recebidos / em análise / concluídos |
| Distribuição por tipo de arquivo | Barras | PDF vs JPG vs PNG |
| Tempo médio de resposta | Indicador | Média de horas entre recebimento e resposta |

**Alterações técnicas necessárias:**

| Arquivo | Alteração |
|---|---|
| `server/routers.ts` | Procedimento `exams.analytics` com queries agregadas |
| `client/src/pages/Dashboard.tsx` | Componentes de gráfico com Recharts ou Chart.js |
| `package.json` | Adicionar dependência `recharts` |

**Critério de aceite:** Dashboard exibe gráfico de linha com volume diário dos últimos 30 dias e indicador de tempo médio de resposta.

---

## Backlog — Versões Futuras

Os itens abaixo foram identificados como relevantes para a evolução do sistema, mas demandam maior esforço de arquitetura e estão reservados para versões posteriores à 1.3.0.

| # | Funcionalidade | Justificativa para Backlog |
|---|---|---|
| 10 | Múltiplos médicos / especialidades | Requer refatoração do schema e do roteamento do webhook |
| 11 | Agendamento de consulta via WhatsApp | Expansão significativa de escopo; requer integração com agenda |

---

## Resumo do Cronograma

| Sprint | Período | Funcionalidades | Tipo de Trabalho |
|---|---|---|---|
| **Sprint 1** | Semanas 1–2 | WhatsApp Business + Domínio de email | Configuração externa (Twilio + Resend) |
| **Sprint 2** | Semanas 3–4 | Nome do paciente + Confirmação de leitura | Backend + Banco de dados |
| **Sprint 3** | Semanas 5–6 | Templates + Filtros + Múltiplos arquivos | Backend + Frontend |
| **Sprint 4** | Semanas 7–8 | Exportação + Gráficos | Frontend + Relatórios |

---

## Critérios de Aceite Globais para a v1.3.0

Para que a versão 1.3.0 seja considerada concluída, todos os itens abaixo devem ser atendidos:

- Paciente consegue enviar exame para o número de produção sem código de ativação
- Email de notificação chega com remetente do domínio verificado do consultório
- Nome do paciente é exibido no Dashboard e na lista de exames
- Médico utiliza template de resposta rápida em menos de 3 cliques
- Lista de exames pode ser filtrada por status clínico e período
- Relatório mensal exportado em CSV com dados corretos
- Dashboard exibe gráfico de volume dos últimos 30 dias
- Todos os testes unitários passando (mínimo 20 testes na v1.3.0)
- Documentação atualizada: `TECHNICAL.md`, `MANUAL_USUARIO.md` e `CONTEXTO_MANUS.md`

---

*Documento elaborado pelo Manus AI em 23/02/2026. Revisar e ajustar prazos conforme disponibilidade do Dr. Leonardo Zacher para validação de cada sprint.*
