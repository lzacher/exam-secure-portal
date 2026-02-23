# Manual do Usuário — Portal Seguro de Exames

**Versão:** 1.2.0  
**Data:** Fevereiro de 2026  
**Responsável:** Dr. Leonardo Zacher  
**Portal:** [https://examportal-ze9lozzd.manus.space](https://examportal-ze9lozzd.manus.space)

> **AVISO DE SEGURANÇA:** Este documento contém informações confidenciais, incluindo tokens e credenciais de acesso. Armazene-o em local seguro e nunca o compartilhe publicamente. Não suba este arquivo para o GitHub ou qualquer repositório público.

---

## 1. O que é o Portal Seguro de Exames

O Portal Seguro de Exames é um sistema que permite que pacientes enviem seus exames médicos (PDF ou imagens) diretamente pelo WhatsApp. O sistema recebe o arquivo, criptografa-o automaticamente para proteção dos dados sensíveis conforme a LGPD, e o encaminha por email ao médico responsável.

O paciente não precisa instalar nenhum aplicativo — basta enviar o arquivo pelo WhatsApp normalmente. O médico recebe o exame na caixa de entrada do email configurado, com todos os dados do paciente e um aviso de sigilo médico. Pelo painel administrativo, o médico pode visualizar o arquivo, alterar o status clínico e responder diretamente ao paciente via WhatsApp.

---

## 2. Credenciais e Configurações (CONFIDENCIAL)

### 2.1 Twilio — WhatsApp Business

O Twilio é o serviço responsável por receber as mensagens de WhatsApp dos pacientes.

| Item | Valor |
|---|---|
| **URL do Console** | [console.twilio.com](https://console.twilio.com) |
| **Número do Sandbox** | `+1 415 523 8886` |
| **Código de Ativação do Sandbox** | `join noon-store` |
| **Account SID** | `AC95****22b1` *(ver Manus Secrets)* |
| **Auth Token** | `268a****7d49` *(ver Manus Secrets)* |
| **URL do Webhook configurada** | `https://examportal-ze9lozzd.manus.space/api/webhook/twilio` |
| **Método do Webhook** | `POST` |

> **Importante:** O Account SID e o Auth Token completos estão armazenados com segurança no painel do Manus em **Settings → Secrets**. Nunca anote esses valores em documentos não protegidos.

**Localização no Console Twilio:**
Para acessar ou alterar o webhook, acesse o Console Twilio → Messaging → Try it out → Send a WhatsApp message → aba **Sandbox settings**.

### 2.2 Resend — Envio de Email

O Resend é o serviço responsável por enviar os exames por email ao médico.

| Item | Valor |
|---|---|
| **URL do Console** | [resend.com](https://resend.com) |
| **API Key** | `re_8****nH19` *(ver Manus Secrets)* |
| **Email Remetente Atual** | `onboarding@resend.dev` (domínio de teste) |
| **Nome Remetente** | `Portal Seguro de Exames` |
| **Email Destinatário** | `leonardo.zacher@gmail.com` |

> **Limitação atual:** O domínio `onboarding@resend.dev` é o domínio de teste do Resend. Para uso em produção com remetente profissional, é necessário verificar um domínio próprio (ver Seção 6.1).

### 2.3 Portal Web — Manus

| Item | Valor |
|---|---|
| **URL do Portal (produção)** | [https://examportal-ze9lozzd.manus.space](https://examportal-ze9lozzd.manus.space) |
| **URL do Painel Administrativo** | [https://examportal-ze9lozzd.manus.space/dashboard](https://examportal-ze9lozzd.manus.space/dashboard) |
| **Repositório GitHub** | [github.com/lzacher/exam-secure-portal](https://github.com/lzacher/exam-secure-portal) |
| **Plataforma de Hospedagem** | Manus (manus.im) |
| **Login do Administrador** | `leonardo.zacher@gmail.com` (via Manus OAuth) |
| **Chave de Criptografia** | `b924****41d7` *(ver Manus Secrets — NUNCA ALTERAR)* |
| **Versão Publicada (checkpoint)** | `74936024` |

> **CRÍTICO:** A chave de criptografia (`ENCRYPTION_KEY`) **nunca deve ser alterada** após o sistema entrar em produção. Se ela for alterada, todos os exames já armazenados no S3 se tornarão ilegíveis, pois foram criptografados com a chave original.

---

## 3. Como Fazer Login no Painel Administrativo

O acesso ao painel é feito pela conta Manus vinculada ao email `leonardo.zacher@gmail.com`. Não há senha separada — o login é feito automaticamente pelo sistema de autenticação Manus OAuth.

**Passo a passo:**

1. Acesse [https://examportal-ze9lozzd.manus.space](https://examportal-ze9lozzd.manus.space)
2. Clique no botão **"Acesso Médico"** no canto superior direito
3. O sistema redireciona automaticamente para o painel após autenticação
4. Você verá o menu lateral com: Dashboard, Exames, Logs de Auditoria e Configurações

---

## 4. Funcionalidades do Painel Administrativo

### 4.1 Dashboard

A página inicial do painel exibe um resumo do sistema em tempo real:

| Indicador | Descrição |
|---|---|
| Total de Exames | Quantidade total de exames recebidos |
| Enviados com Sucesso | Exames encaminhados ao email do médico |
| Processando | Exames aguardando processamento |
| Com Erro | Exames que falharam no processamento |

A seção "Exames Recentes" exibe os últimos 5 exames recebidos com status, número do paciente e data.

### 4.2 Exames

A página de Exames exibe a lista completa de todos os exames recebidos. Clicar em um exame abre o Gerenciador de Exames.

| Coluna | Descrição |
|---|---|
| ID | Número único do exame no sistema |
| Paciente | Número de telefone (e nome, se informado) |
| Arquivo | Nome do arquivo enviado pelo paciente |
| Tipo | PDF, JPG ou PNG |
| Tam. | Tamanho do arquivo em KB/MB |
| Status Sist. | `Recebido`, `Criptografado`, `Enviado` ou `Erro` |
| Status Clínico | `Recebido`, `Em Análise` ou `Concluído` |
| Data | Data e hora do recebimento |

### 4.3 O Gerenciador de Exames

Ao clicar em um exame na lista, um modal se abre com três abas, permitindo uma gestão completa do exame:

**Aba 1: Detalhes**

Esta aba centraliza todas as informações do exame e permite o controle do fluxo de trabalho. O campo **Status Clínico** permite alterar o andamento do exame entre "Recebido", "Em Análise" e "Concluído". A aba também exibe a mensagem original do paciente, o histórico de respostas enviadas e um botão para reenviar o email de notificação.

**Aba 2: Visualizar Arquivo**

Permite visualizar o arquivo do exame de forma segura, sem precisar fazer o download. O arquivo é descriptografado em tempo real e exibido diretamente no navegador (PDF ou imagem). Um botão permite baixar o arquivo original para o computador.

**Aba 3: Responder Paciente**

Esta funcionalidade permite enviar uma mensagem de texto diretamente para o WhatsApp do paciente. Após o envio, o status clínico do exame é automaticamente atualizado para "Concluído" e a resposta fica registrada no histórico.

### 4.4 Logs de Auditoria

A página de Logs de Auditoria registra todas as operações realizadas sobre dados sensíveis, conforme exigido pela LGPD. Cada entrada contém data, ação, ID do exame, descrição e IP de origem.

### 4.5 Configurações

A página de Configurações permite ajustar os dados do médico e as preferências do sistema.

- **Dados do Médico:** Nome, email de destino, CRM e especialidade.
- **Configurações de Email:** Nome e email do remetente (requer domínio verificado no Resend).
- **Tamanho máximo de arquivo:** Define o limite em MB para os arquivos recebidos.
- **Notificações push:** Ativa/desativa notificações no painel.
- **Enviar exame em anexo no email:** Quando ativado (padrão), o email enviado ao médico contém o arquivo do exame como anexo. Quando desativado, o email funciona apenas como notificação, e o arquivo deve ser acessado pelo Gerenciador de Exames no painel.

Após alterar qualquer campo, clique em **"Salvar Configurações"** para aplicar as mudanças.

---

## 5. Como o Paciente Envia um Exame

O processo para o paciente é simples e não requer nenhum cadastro ou aplicativo adicional:

**No ambiente de sandbox (atual — para testes):**

1. O paciente abre o WhatsApp no celular
2. Adiciona o número `+1 415 523 8886` aos contatos (nome sugerido: "Portal Exames Dr. Zacher")
3. Na primeira vez, envia a mensagem: `join noon-store`
4. Aguarda a confirmação do Twilio: *"You are all set! The sandbox can now send/receive messages..."*
5. Envia o arquivo PDF ou imagem do exame normalmente
6. Recebe a confirmação automática: *"Seu exame foi recebido com sucesso! Estamos processando e encaminhando ao médico de forma segura."*

---

## 6. Procedimentos de Manutenção

### 6.1 Configurar Domínio de Email Profissional (Resend)

Para substituir o remetente `onboarding@resend.dev` por um email profissional (ex: `exames@seudominio.com.br`):

1. Acesse [resend.com/domains](https://resend.com/domains)
2. Clique em **"Add Domain"** e informe seu domínio
3. Configure os registros DNS indicados pelo Resend no painel do seu provedor de domínio
4. Aguarde a verificação (pode levar até 48 horas)
5. No painel do portal, acesse **Configurações** e atualize o campo **"Email Remetente"**

### 6.2 Ativar Número WhatsApp Business Próprio

Para migrar do sandbox para o número `+55 51 99964-6586` (ou outro número próprio):

1. No Console Twilio, acesse **Messaging → Senders → WhatsApp Senders**
2. Solicite a aprovação do número como WhatsApp Business Sender
3. Após aprovação, configure o webhook do novo número para: `https://examportal-ze9lozzd.manus.space/api/webhook/twilio`
4. Pacientes poderão enviar exames diretamente, sem o código de ativação

### 6.3 Atualizar Credenciais

Para atualizar qualquer credencial (Twilio, Resend, etc.):

1. Acesse o painel do Manus em [manus.im](https://manus.im)
2. Abra o projeto **Portal Seguro de Exames**
3. Acesse **Management UI → Settings → Secrets**
4. Localize a variável e atualize o valor

### 6.4 Verificação Periódica do Sistema

Recomenda-se verificar mensalmente:

- **Logs de Auditoria:** confirmar que não há erros recorrentes
- **Exames com status "Erro":** investigar e reenviar se necessário
- **Saldo Twilio:** garantir créditos suficientes para envio de mensagens
- **Validade da API Key do Resend:** verificar se não expirou

---

## 7. Procedimento de Publicação de Novas Versões

Sempre que o Manus AI realizar alterações no sistema, siga este procedimento para publicar a versão atualizada:

### Passo 1 — Solicitar o Checkpoint

Peça ao Manus AI para salvar um checkpoint. Aguarde a confirmação com o `version_id` (ex: `74936024`).

### Passo 2 — Publicar pelo Painel

1. Abra o painel de gerenciamento do Manus (Management UI, à direita da janela de chat)
2. Localize o checkpoint mais recente na lista
3. Clique no botão **"Publish"** no cabeçalho superior direito
4. Aguarde a confirmação de publicação

### Passo 3 — Verificar a Publicação

Após alguns instantes, acesse o portal em produção e confirme que as alterações estão visíveis:

```
https://examportal-ze9lozzd.manus.space/
```

### Passo 4 — Confirmar o GitHub

O checkpoint salva automaticamente o código no repositório GitHub. Para confirmar:

```
https://github.com/lzacher/exam-secure-portal
```

> **Atenção com migrações de banco:** Se a nova versão incluir alterações no banco de dados (novas colunas ou tabelas), o Manus AI deve executar `pnpm db:push` antes da publicação. A ausência deste passo pode causar erros silenciosos no sistema, como a lista de exames aparecer vazia no Dashboard.

---

## 8. Solução de Problemas Comuns

| Problema | Causa Provável | Solução |
|---|---|---|
| Paciente envia exame mas não recebe confirmação | Webhook não configurado ou credenciais Twilio incorretas | Verificar URL do webhook no Console Twilio e credenciais no Manus Secrets |
| Dashboard mostra contadores mas lista de exames vazia | Migração de banco não aplicada | Solicitar ao Manus AI que execute `pnpm db:push` |
| Email não chega ao médico | API Key do Resend inválida ou expirada | Verificar/renovar a API Key no painel do Resend |
| Erro ao visualizar arquivo no painel | Arquivo não encontrado no S3 ou chave de criptografia alterada | Verificar se `ENCRYPTION_KEY` não foi alterada; verificar logs de auditoria |
| Login não funciona | Cookie de sessão expirado | Limpar cookies do navegador e tentar novamente |
| Paciente não consegue enviar (sandbox) | Código de ativação não enviado | Paciente deve enviar `join noon-store` para `+1 415 523 8886` antes do primeiro uso |

---

## 9. Contatos de Suporte

| Serviço | Suporte |
|---|---|
| **Manus (hospedagem)** | [help.manus.im](https://help.manus.im) |
| **Twilio (WhatsApp)** | [help.twilio.com](https://help.twilio.com) |
| **Resend (email)** | [resend.com/support](https://resend.com) |
| **GitHub (código)** | [github.com/lzacher/exam-secure-portal](https://github.com/lzacher/exam-secure-portal) |

---

## 10. Histórico de Versões

| Versão | Data | Descrição |
|---|---|---|
| **1.2.0** | **23/02/2026** | **Fluxo completo validado em produção pelo Dr. Leonardo Zacher. Correção crítica de migração de banco (colunas clinicalStatus, replyText, repliedAt, replySent, messageBody, emailAttachmentEnabled). Adicionado procedimento de publicação (Seção 7). Adicionada tabela de solução de problemas atualizada.** |
| 1.1.0 | 23/02/2026 | Gerenciador de Exames com visualizador de arquivos, resposta ao paciente via WhatsApp e sistema de status clínico. Adicionada opção para desativar anexo de email. |
| 1.0.0 | 22/02/2026 | Versão inicial — recebimento via WhatsApp Sandbox, criptografia AES-256-GCM, envio por email via Resend, painel administrativo completo |

---

*Este documento foi gerado e atualizado pelo Manus AI em fevereiro de 2026 e deve ser revisado sempre que houver mudanças nas configurações ou funcionalidades do sistema.*
