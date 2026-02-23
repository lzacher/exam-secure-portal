# Manual do Usuário — Portal Seguro de Exames

**Versão:** 1.1.0  
**Data:** Fevereiro de 2026  
**Responsável:** Dr. Leonardo Zacher  
**Portal:** [https://examportal-ze9lozzd.manus.space](https://examportal-ze9lozzd.manus.space)

> **AVISO DE SEGURANÇA:** Este documento contém informações confidenciais, incluindo tokens e credenciais de acesso. Armazene-o em local seguro e nunca o compartilhe publicamente. Não suba este arquivo para o GitHub ou qualquer repositório público.

---

## 1. O que é o Portal Seguro de Exames

O Portal Seguro de Exames é um sistema que permite que pacientes enviem seus exames médicos (PDF ou imagens) diretamente pelo WhatsApp. O sistema recebe o arquivo, criptografa-o automaticamente para proteção dos dados sensíveis conforme a LGPD, e o encaminha por email ao médico responsável.

O paciente não precisa instalar nenhum aplicativo — basta enviar o arquivo pelo WhatsApp normalmente. O médico recebe o exame na caixa de entrada do email configurado, com todos os dados do paciente e um aviso de sigilo médico.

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
| Com Erro | Exames que falharam no processamento |
| Últimas 24 horas | Exames recebidos nas últimas 24 horas |

A seção "Exames Recentes" exibe os últimos exames recebidos com status, número do paciente e data.

### 4.2 Exames

A página de Exames exibe a lista completa de todos os exames recebidos. **Clicar em um exame abre o novo Gerenciador de Exames.**

| Coluna | Descrição |
|---|---|
| ID | Número único do exame no sistema |
| Paciente | Número de telefone (e nome, se informado) |
| **Arquivo** | **Nome do arquivo enviado pelo paciente** |
| Tipo | PDF, JPG ou PNG |
| Tam. | Tamanho do arquivo em KB/MB |
| Status Sist. | `Recebido`, `Criptografado`, `Enviado` ou `Erro` |
| **Status Clínico** | **`Recebido`, `Em Análise` ou `Concluído`** |
| Data | Data e hora do recebimento |

### 4.3 O Gerenciador de Exames (NOVO)

Ao clicar em um exame na lista, um modal se abre com três abas, permitindo uma gestão completa do exame:

#### Aba 1: Detalhes

Esta aba centraliza todas as informações do exame e permite o controle do fluxo de trabalho.

- **Status Clínico:** Permite alterar o status do exame com um clique. As opções são:
  - **Recebido:** Status inicial padrão.
  - **Em Análise:** Indica que o exame está sendo avaliado pelo médico.
  - **Concluído:** Marca o exame como finalizado.
- **Informações do Exame:** Exibe todos os metadados, como nome do arquivo, paciente, telefone, tipo, tamanho e datas.
- **Mensagem do Paciente:** Se o paciente enviou um texto junto com o arquivo no WhatsApp, a mensagem é exibida aqui.
- **Histórico de Respostas:** Mostra as respostas que já foram enviadas ao paciente via WhatsApp.
- **Ações:**
  - **Reenviar por Email:** Reenvia o email de notificação com o anexo (se ativado).

#### Aba 2: Visualizar Arquivo

Permite visualizar o arquivo do exame de forma segura, sem precisar fazer o download.

- **Carregar e Visualizar:** O arquivo é descriptografado em tempo real e exibido diretamente no navegador (PDF ou imagem).
- **Download:** Um botão permite baixar o arquivo original para o seu computador.
- **Aviso LGPD:** Um lembrete de segurança é exibido para reforçar a confidencialidade dos dados.

#### Aba 3: Responder Paciente

Esta funcionalidade permite enviar uma mensagem de texto diretamente para o WhatsApp do paciente.

- **Caixa de Resposta:** Um campo de texto para digitar a resposta.
- **Histórico:** Exibe a mensagem original do paciente e as respostas já enviadas para dar contexto.
- **Enviar Resposta:** Envia a mensagem para o número do paciente que originou o exame.

### 4.4 Logs de Auditoria

A página de Logs de Auditoria registra todas as operações realizadas sobre dados sensíveis, conforme exigido pela LGPD. Cada entrada contém data, ação, ID do exame, descrição e IP de origem.

### 4.5 Configurações

A página de Configurações permite ajustar os dados do médico e as preferências do sistema.

- **Dados do Médico:** Nome, email de destino, CRM e especialidade.
- **Configurações de Email:** Nome e email do remetente (requer domínio verificado no Resend).
- **Segurança e Limites:**
  - **Tamanho máximo de arquivo:** Define o limite em MB para os arquivos recebidos.
  - **Notificações push:** Ativa/desativa notificações no painel.
  - **(NOVO) Enviar exame em anexo no email:**
    - **Ativado (padrão):** O email enviado ao médico contém o arquivo do exame (PDF/imagem) como anexo.
    - **Desativado:** O email funciona apenas como uma notificação leve, sem anexo. O arquivo deve ser acessado e visualizado pelo Gerenciador de Exames no painel.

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

(As seções 6.1 a 6.5 permanecem as mesmas do manual anterior, cobrindo a configuração de domínio de email, ativação de número do WhatsApp, atualização de credenciais, backup e verificação do sistema.)

---

## 7. Solução de Problemas Comuns

(A seção 7 permanece a mesma do manual anterior, cobrindo os problemas mais comuns e suas soluções.)

---

## 8. Contatos de Suporte

| Serviço | Suporte |
|---|---|
| **Manus (hospedagem)** | [help.manus.im](https://help.manus.im) |
| **Twilio (WhatsApp)** | [help.twilio.com](https://help.twilio.com) |
| **Resend (email)** | [resend.com/support](https://resend.com) |
| **GitHub (código)** | [github.com/lzacher/exam-secure-portal](https://github.com/lzacher/exam-secure-portal) |

---

## 9. Histórico de Versões

| Versão | Data | Descrição |
|---|---|---|
| **1.1.0** | **Fev/2026** | **Adicionado Gerenciador de Exames com visualizador de arquivos, resposta ao paciente via WhatsApp e sistema de status clínico. Adicionada opção para desativar anexo de email.** |
| 1.0.0 | Fev/2026 | Versão inicial — recebimento via WhatsApp Sandbox, criptografia AES-256-GCM, envio por email via Resend, painel administrativo completo |

---

*Este documento foi gerado automaticamente pelo Manus AI em fevereiro de 2026 e deve ser atualizado sempre que houver mudanças nas configurações ou funcionalidades do sistema.*
