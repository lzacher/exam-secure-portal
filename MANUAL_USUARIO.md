# Manual do Usuário — Portal Seguro de Exames

**Versão:** 1.0.0  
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

A página de Exames exibe a lista completa de todos os exames recebidos, com as seguintes informações para cada um:

| Coluna | Descrição |
|---|---|
| ID | Número único do exame no sistema |
| Paciente | Número de telefone (e nome, se informado) |
| Tipo | PDF, JPG ou PNG |
| Tamanho | Tamanho do arquivo em KB/MB |
| Status | `Recebido`, `Criptografado`, `Enviado` ou `Erro` |
| Data | Data e hora do recebimento |
| Ações | Botão para reenviar o exame por email |

O botão **"Reenviar"** permite encaminhar novamente um exame ao email do médico caso o email original não tenha chegado. O sistema busca o arquivo criptografado no S3, descriptografa-o e envia novamente.

### 4.3 Logs de Auditoria

A página de Logs de Auditoria registra todas as operações realizadas sobre dados sensíveis, conforme exigido pela LGPD. Cada entrada contém:

| Campo | Descrição |
|---|---|
| Data/Hora | Timestamp preciso do evento |
| Ação | Tipo de evento (recebimento, criptografia, envio, erro) |
| Exame ID | Referência ao exame relacionado |
| Descrição | Detalhes do evento |
| IP | Endereço IP de origem |

Esses logs são imutáveis — não é possível editá-los ou excluí-los pelo painel, garantindo a integridade da trilha de auditoria.

### 4.4 Configurações

A página de Configurações permite ajustar os dados do médico destinatário:

| Campo | Descrição |
|---|---|
| Nome completo | Nome do médico exibido no email |
| Email de destino | Email que receberá os exames |
| CRM | Número do CRM (opcional) |
| Especialidade | Especialidade médica (opcional) |
| Email remetente | Email do remetente (configurado no Resend) |
| Nome remetente | Nome exibido como remetente |
| Notificações push | Ativar/desativar notificações no painel |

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

**No ambiente de produção (com número próprio — futuro):**

Quando o número `+55 51 99964-6586` estiver ativo no Twilio, o paciente simplesmente envia o arquivo diretamente para esse número, sem necessidade do código de ativação.

---

## 6. Procedimentos de Manutenção

### 6.1 Configurar Domínio de Email Próprio no Resend

Para que os emails cheguem com remetente profissional (ex: `exames@seudominio.com.br`) e sem risco de cair no spam:

1. Acesse [resend.com/domains](https://resend.com/domains)
2. Clique em **"Add Domain"** e informe seu domínio
3. O Resend fornecerá registros DNS (TXT e MX) para adicionar no seu provedor de domínio
4. Após verificação (pode levar até 24h), o domínio estará ativo
5. No painel do portal → Configurações, atualize o campo **"Email remetente"** para `exames@seudominio.com.br`
6. Clique em **"Salvar Configurações"**

### 6.2 Ativar Número WhatsApp Business Próprio

Para usar o número `+55 51 99964-6586` em produção:

1. Acesse [console.twilio.com/us1/develop/sms/whatsapp/senders](https://console.twilio.com/us1/develop/sms/whatsapp/senders)
2. Clique em **"Add WhatsApp Sender"**
3. Informe o número `+5551999646586` (formato E.164)
4. O Twilio iniciará o processo de aprovação junto ao Meta (pode levar dias a semanas)
5. Após aprovação, configure o webhook no novo número com a mesma URL: `https://examportal-ze9lozzd.manus.space/api/webhook/twilio`

### 6.3 Atualizar Credenciais do Twilio ou Resend

Se precisar atualizar o Account SID, Auth Token ou API Key do Resend:

1. Acesse o painel do Manus
2. Vá em **Settings → Secrets**
3. Localize a variável desejada (`TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` ou `RESEND_API_KEY`)
4. Clique em editar e insira o novo valor
5. O sistema aplica a mudança automaticamente sem necessidade de republicar

### 6.4 Fazer Backup dos Dados

Os dados do sistema estão armazenados em três locais:

| Dado | Localização | Como Exportar |
|---|---|---|
| Metadados dos exames | Banco de dados MySQL (Manus) | Painel Manus → Database → Export |
| Arquivos criptografados | S3 (Manus Storage) | Contato com suporte Manus |
| Código-fonte | GitHub: `lzacher/exam-secure-portal` | Download do repositório |
| Configurações/Secrets | Manus Secrets | Anotar manualmente em local seguro |

### 6.5 Verificar se o Sistema está Funcionando

Para verificar rapidamente se o webhook está ativo, acesse no navegador:

```
https://examportal-ze9lozzd.manus.space/api/webhook/twilio
```

Se retornar `{"status":"ok","service":"Portal Seguro de Exames — Webhook Twilio"}`, o sistema está operacional.

---

## 7. Solução de Problemas Comuns

### O exame não apareceu no Dashboard

**Possível causa 1 — Paciente não fez o "join":** No sandbox, o paciente precisa enviar `join noon-store` para o número `+1 415 523 8886` antes de enviar exames. Verifique se o paciente recebeu a confirmação do Twilio.

**Possível causa 2 — Tipo de arquivo não aceito:** O sistema aceita apenas PDF, JPG e PNG. Arquivos DOCX, HEIC ou outros formatos são rejeitados automaticamente, e o paciente recebe uma orientação pelo WhatsApp.

**Possível causa 3 — Arquivo maior que 10 MB:** O limite é de 10 MB por arquivo. Arquivos maiores são rejeitados.

**Como verificar:** Acesse o Console Twilio → Monitor → Logs → Messaging e verifique se há erros na mensagem recebida.

### O email não chegou na caixa de entrada

**Possível causa 1 — Email no spam:** Verifique a pasta de spam do `leonardo.zacher@gmail.com`. Emails do domínio `onboarding@resend.dev` podem ser filtrados por alguns provedores.

**Possível causa 2 — Verificar no Resend:** Acesse [resend.com/emails](https://resend.com/emails) e verifique se o email aparece como enviado. Se aparecer como `delivered`, o problema é no filtro do Gmail.

**Solução:** Use o botão **"Reenviar"** na página de Exames do painel para tentar novamente. Para solução definitiva, configure um domínio próprio verificado no Resend (ver Seção 6.1).

### Erro "Acesso restrito a administradores" ao salvar configurações

O usuário logado não tem papel de administrador no banco de dados. Para corrigir, entre em contato com o suporte técnico para executar o seguinte comando SQL no banco:

```sql
UPDATE users SET role = 'admin' WHERE email = 'leonardo.zacher@gmail.com';
```

Após a atualização, faça logout e login novamente para que o novo papel seja reconhecido.

### O portal não abre ou exibe erro 500

1. Verifique se o portal está publicado acessando o painel do Manus
2. Se necessário, clique em **Publish** para republicar a versão mais recente
3. Aguarde 1-2 minutos para o servidor reiniciar completamente

---

## 8. Contatos de Suporte

| Serviço | Suporte |
|---|---|
| **Manus (hospedagem)** | [help.manus.im](https://help.manus.im) |
| **Twilio (WhatsApp)** | [help.twilio.com](https://help.twilio.com) |
| **Resend (email)** | [resend.com/support](https://resend.com/support) |
| **GitHub (código)** | [github.com/lzacher/exam-secure-portal](https://github.com/lzacher/exam-secure-portal) |

---

## 9. Histórico de Versões

| Versão | Data | Descrição |
|---|---|---|
| 1.0.0 | Fev/2026 | Versão inicial — recebimento via WhatsApp Sandbox, criptografia AES-256-GCM, envio por email via Resend, painel administrativo completo |

---

*Este documento foi gerado automaticamente pelo Manus AI em fevereiro de 2026 e deve ser atualizado sempre que houver mudanças nas configurações ou funcionalidades do sistema.*
