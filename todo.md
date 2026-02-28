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
