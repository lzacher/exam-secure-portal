# Portal Seguro de Exames - TODO

## Backend
- [x] Schema do banco de dados: exams, audit_logs, doctor_configs
- [x] Migração do banco de dados (pnpm db:push)
- [x] Webhook POST /api/webhook/twilio para receber mensagens WhatsApp
- [x] Validação de assinatura Twilio (segurança)
- [x] Módulo de criptografia AES-256 para arquivos
- [x] Download e criptografia de mídia do Twilio
- [x] Upload de arquivo criptografado para S3 com chave não-enumerável
- [x] Integração Resend: envio de email com exame anexado ao médico
- [x] tRPC: listar exames (admin)
- [x] tRPC: obter configuração do médico
- [x] tRPC: salvar configuração do médico (email, nome)
- [x] tRPC: listar logs de auditoria
- [x] tRPC: reenviar exame por email
- [x] tRPC: estatísticas do dashboard
- [x] Notificação push ao médico quando novo exame chega
- [x] Validação de tipos de arquivo (PDF, JPG, PNG) e tamanho máximo

## Frontend
- [x] Design system: tema médico azul/branco, fonte Inter
- [x] Layout com DashboardLayout e sidebar
- [x] Página Home (landing pública com instruções para pacientes)
- [x] Página Dashboard (visão geral: total exames, pendentes, enviados)
- [x] Página Exames (tabela com histórico, status, ações)
- [x] Página Configurações (email do médico, nome, preferências)
- [x] Página Logs de Auditoria (tabela com rastreabilidade LGPD)
- [x] Modal de detalhes do exame
- [x] Badge de status (recebido, criptografado, enviado, erro)
- [x] Indicador de conformidade LGPD no rodapé

## Testes
- [x] Teste do webhook Twilio (validação de assinatura)
- [x] Teste do módulo de criptografia AES-256
- [x] Teste do fluxo de envio de email

## Segurança / LGPD
- [x] Validação de assinatura HMAC do Twilio
- [x] Criptografia AES-256-GCM para todos os arquivos
- [x] Chaves S3 com sufixo aleatório (não-enumeráveis)
- [x] Logs de auditoria para todas as operações
- [x] Sem armazenamento de dados pessoais desnecessários

## Bugs
- [x] Menu lateral (sidebar) não aparece após login — itens Dashboard, Exames, Logs, Configurações não visíveis
- [x] Validação de assinatura Twilio falhando em produção (proxy reverso) — corrigido com múltiplas variações de URL
- [x] fromEmail inválido (exames@noreply.com) — corrigido para onboarding@resend.dev (domínio de teste Resend)
- [x] Menu Dashboard/Configurações não aparece após login na versão publicada — corrigido: oauth.ts agora redireciona para /dashboard após login bem-sucedido
- [x] Webhook recebe mensagem mas falha ao processar exame — resolvido: URL fixa do portal adicionada como primeira variação na validação, fluxo completo testado e confirmado

## Documentação
- [x] Criar TECHNICAL.md — documentação técnica completa para programadores
- [x] Criar MANUAL_USUARIO.md — manual do usuário com configurações e tokens
- [x] Dashboard mostra contadores mas lista de exames vazia — corrigido: migrações do banco aplicadas manualmente
- [x] Atualizar TECHNICAL.md para v1.1.0 com novas colunas, histórico de bugs e procedimento de publicação
- [x] Atualizar MANUAL_USUARIO.md para v1.2.0 com fluxo validado e procedimento de publicação (Seção 7)
- [x] Atualizar CONTEXTO_MANUS.md para v1.2.0 com estado atual, bugs corrigidos e próximos passos — corrigido: migrações do banco aplicadas manualmente (colunas clinicalStatus, replyText, repliedAt, replySent, messageBody e emailAttachmentEnabled adicionadas)
- [x] Criar ROADMAP_v1.3.0.md — cronograma de implementação das 11 funcionalidades propostas em 4 sprints quinzenais
- [x] Criar GUIA_WHATSAPP_BUSINESS_TWILIO.md — passo a passo completo para registrar +5551999646586 como WhatsApp Business Sender no Twilio (6 partes, checklist de conclusão)
- [x] Corrigir erro 403 Forbidden no webhook Twilio — TWILIO_ACCOUNT_SID e TWILIO_AUTH_TOKEN atualizados com credenciais Live corretas (27/02/2026)

## Sprint 1 — v1.3.0 (E-mail Aprimorado, Toggle e Deleção Híbrida)

- [x] Schema: adicionar `emailNotificationEnabled` em `doctor_configs`
- [x] Schema: adicionar `deletedAt` e `deleteReason` em `exams`
- [x] Migração: executar `pnpm db:push`
- [x] db.ts: adicionar `countExamsByPhone(phone)`
- [x] db.ts: adicionar `deleteExamFile(examId)` (deleta S3, limpa campos, registra `deletedAt`)
- [x] db.ts: atualizar `getDoctorConfig` para incluir `emailNotificationEnabled`
- [x] server/cron.ts: cron job diário 03:00 para deleção automática de exames concluídos
- [x] examService.ts: e-mail enriquecido com link direto e histórico do paciente
- [x] examService.ts: respeitar toggle `emailNotificationEnabled` antes de enviar e-mail
- [x] examService.ts: nova função `sendReplyConfirmationEmail()`
- [x] routers.ts: procedimento `exams.deleteFile(id)`
- [x] routers.ts: procedimento `exams.runCleanup()`
- [x] routers.ts: `exams.replyToPatient` chama `sendReplyConfirmationEmail` após resposta
- [x] routers.ts: `config.update` aceita e salva `emailNotificationEnabled`
- [x] Settings.tsx: toggle "Notificação por e-mail ao receber exame" (on/off)
- [x] Settings.tsx: toggle "Enviar arquivo em anexo no e-mail" (on/off, já existente — revisado)
- [x] Settings.tsx: configuração de prazo de deleção automática (1–30 dias)
- [x] Exams.tsx: botão "Remover Arquivo" no modal (visível quando clinicalStatus = completed)
- [x] Exams.tsx: indicador visual "Arquivo removido em [data]" para exames deletados
- [x] PLANO_EVOLUCAO_v1.3.0.md: atualizado com toggle de e-mail e escopo revisado
- [ ] Testes: cobrir deleteExamFile, toggle de e-mail e sendReplyConfirmationEmail

## Sprint 2 — v1.3.0 (Visão por Paciente)

- [ ] db.ts: `listPatients(limit, offset)` com query agregada
- [ ] db.ts: `countPatients()`
- [ ] db.ts: `listExamsByPhone(phone, limit, offset)`
- [ ] routers.ts: router `patients` com `list` e `getHistory`
- [ ] Patients.tsx: nova página com lista de pacientes e busca
- [ ] PatientHistory.tsx: nova página de histórico por paciente
- [ ] App.tsx: registrar rotas `/patients` e `/patients/:phone`
- [x] DashboardLayout.tsx: adicionar item "Pacientes" no menu lateral

## Sprint 3 — v1.3.0 (Produtividade)

- [ ] Schema: nova tabela `reply_templates`
- [ ] Migração: executar `pnpm db:push`
- [ ] routers.ts: filtros em `exams.list` (search, clinicalStatus, dateFrom, dateTo, mimeType)
- [ ] db.ts: query dinâmica com WHERE condicional
- [ ] Exams.tsx: barra de filtros persistente
- [ ] routers.ts: CRUD `templates.*`
- [ ] db.ts: helpers de templates
- [ ] Exams.tsx: dropdown de templates na aba de resposta
- [ ] Settings.tsx: seção de gerenciamento de templates

## Agente WhatsApp v2 — branch feature/agente-whatsapp

- [x] Schema: adicionar cpf, sessionState, examsInSession, cpfAttempts em patient_sessions
- [x] Migração: pnpm db:push
- [x] webhookTwilio.ts: máquina de estados completa (awaiting_name → awaiting_cpf → ready → waiting_more)
- [x] webhookTwilio.ts: validação de CPF (dígitos verificadores, máx 3 tentativas)
- [x] webhookTwilio.ts: validação síncrona de formato e tamanho antes de responder
- [x] webhookTwilio.ts: estados SIM/NÃO para múltiplos arquivos
- [x] webhookTwilio.ts: timeout automático de sessão (30 min)
- [x] Testes: 77 passando, 13 TODO
- [ ] Bug: nome não foi solicitado no primeiro contato real — investigar se sessão antiga estava cadastrada com estado "named" do v1
- [ ] Dashboard: exibir nome + CPF na coluna de identificação do paciente
- [ ] Dashboard/Exams: agrupar exames do mesmo paciente (mesmo telefone) para visualização
- [ ] db.ts: atualizar getPatientSession para retornar cpf e sessionState
- [ ] Exams.tsx: coluna "Paciente" mostra nome + CPF (se disponíveis) em vez de só telefone

## Visão por Paciente — branch feature/agente-whatsapp

- [ ] db.ts: getPatientCpf(phone) — busca CPF da sessão do paciente
- [ ] db.ts: listPatients() — query agrupada por telefone com nome, CPF, total de exames, último exame
- [ ] db.ts: listExamsByPhone(phone) — exames de um paciente específico
- [ ] routers.ts: patients.list — lista pacientes agrupados
- [ ] routers.ts: patients.getHistory(phone) — histórico de exames por paciente
- [ ] routers.ts: exams.list — enriquecer retorno com CPF do paciente (join com patient_sessions)
- [ ] Exams.tsx: coluna "Paciente" exibe nome + CPF formatado (xxx.xxx.xxx-xx)
- [ ] Exams.tsx: modal de detalhes exibe CPF na seção de informações do paciente
- [ ] Patients.tsx: nova página com lista agrupada por paciente (nome, CPF, telefone, total de exames, último envio)
- [ ] Patients.tsx: clique no paciente abre histórico completo de exames
- [ ] App.tsx: registrar rotas /patients e /patients/:phone
- [x] DashboardLayout.tsx: adicionar item "Pacientes" no menu lateral

## Melhorias v1.4.0 — Exclusão de Contatos e Fix QR Code

- [x] webhookTwilio.ts: ignorar mensagem pré-preenchida do QR Code como nome (detectar texto específico e responder com boas-vindas)
- [x] db.ts: novo helper deletePatient(phone) — exclui patient_sessions + exames + S3 do paciente
- [x] routers.ts: novo procedure patients.deleteContact(phone) — exclui contato e todos seus exames
- [x] routers.ts: novo procedure patients.deleteContacts(phones[]) — exclusão em massa
- [x] Patients.tsx: botão "Excluir Contato" individual por paciente (com confirmação)
- [x] Patients.tsx: checkbox de seleção múltipla + botão "Excluir Selecionados"
- [x] cron.ts: runCleanupJob deve excluir patient_sessions quando todos os exames do paciente forem deletados
- [x] Excluir registro incorreto "Siga As Instruções..." do banco de dados
- [x] Testes: cobrir fix QR Code, deletePatient, deleteContacts

## Melhorias v1.5.0 — Remoção do Resend e criação do .env.example (branch feature/vps-ready)

- [ ] schema.ts: remover colunas fromEmail, fromName, emailAttachmentEnabled, emailNotificationEnabled
- [ ] routers.ts: remover campos de email do config.upsert e procedure exams.resend
- [ ] Settings.tsx: remover seção de configuração de email e toggles de notificação por email
- [ ] package.json: remover dependência resend
- [ ] Criar .env.example com variáveis necessárias para VPS (sem Resend, sem OAuth Manus)
- [ ] Rodar testes e verificar compilação sem erros

## Fix v1.5.1 — Visualização de PDF no popup (Pacientes)

- [x] Patients.tsx: corrigir popup de visualização para usar iframe com data URI para PDFs e img tag para imagens

## Deploy VPS — branch feature/vps-ready

- [x] Implementar autenticação local (email + senha + bcrypt + JWT)
  - [x] server/_core/localAuth.ts — rotas POST /api/auth/login e /api/auth/logout
  - [x] server/db.ts — função getUserByEmail()
  - [x] drizzle/schema.ts — campo passwordHash na tabela users
  - [x] server/_core/index.ts — registrar rotas de auth local
  - [x] client/src/pages/Login.tsx — página de login local
  - [x] client/src/App.tsx — rota /login
  - [x] client/src/components/DashboardLayout.tsx — redirecionar para /login
- [x] Corrigir Dockerfile
  - [x] Remover COPY client/dist (output do Vite é dist/public/)
  - [x] Instalar todas as deps (não só --prod) para resolver vite em runtime
- [x] Criar docker-compose.yml para VPS
- [x] Criar medsuite.env com credenciais na VPS
- [x] Script de setup do usuário admin (scripts/setup-admin.mjs)
- [x] Build Docker bem-sucedido na VPS
- [x] Containers rodando em produção (medsuite-app, medsuite-mysql, medsuite-minio)
- [x] Executar migrações do banco (SQL aplicado manualmente)
- [x] Executar setup-admin para criar usuário admin (admin@medsuite.local / admin123)
- [x] Testar login em https://srv1633059.hstgr.cloud/login — HTTP 200
- [x] Atualizar webhook do Twilio para https://srv1633059.hstgr.cloud/api/webhook/twilio
