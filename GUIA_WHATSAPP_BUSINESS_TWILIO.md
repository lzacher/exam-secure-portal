# Guia: Registrar Número WhatsApp Business no Twilio

**Portal Seguro de Exames — Dr. Leonardo Zacher**  
**Número a registrar:** `+55 51 99964-6586`  
**Data de elaboração:** 23 de fevereiro de 2026  
**Versão:** 1.0

---

## Visão Geral do Processo

O registro do número próprio como WhatsApp Business Sender no Twilio envolve três partes:

| Parte | Responsável | Tempo estimado |
|---|---|---|
| **1. Verificar e preparar o número** | Dr. Leonardo (você) | 5 minutos |
| **2. Fazer upgrade da conta Twilio** | Dr. Leonardo (você) | 5 minutos |
| **3. Registrar o número via Self Sign-up** | Dr. Leonardo (você) | 15 minutos |
| **4. Atualizar o código do portal** | Manus | 10 minutos |

**Total estimado:** 35 minutos (mais eventual tempo de aprovação do Meta, geralmente instantâneo).

---

## Parte 1 — Verificar e Preparar o Número

### Passo 1.1 — Verificar se o número usa WhatsApp atualmente

O número `+55 51 99964-6586` **não pode estar ativo no WhatsApp** (nem no app pessoal, nem no WhatsApp Business App) para ser registrado na API. Verifique:

1. Abra o WhatsApp no celular onde esse número está ativo.
2. Vá em **Configurações** (ícone de engrenagem) → **Conta**.
3. Se o número aparecer como conta ativa, você precisará excluí-la antes de continuar.

**Se o número JÁ usa WhatsApp — como excluir a conta:**

> ⚠️ **Atenção:** A exclusão apaga o histórico de conversas desse número no WhatsApp. Faça backup se necessário antes de prosseguir.

1. No WhatsApp, vá em **Configurações → Conta → Excluir minha conta**
2. Digite o número `+55 51 99964-6586` para confirmar
3. Toque em **Excluir minha conta**
4. **Aguarde 24 horas** antes de iniciar o registro no Twilio

**Se o número NÃO usa WhatsApp** — pule direto para a Parte 2.

---

## Parte 2 — Fazer Upgrade da Conta Twilio

> **Por que é necessário?** A conta gratuita (Trial) do Twilio não permite registrar WhatsApp Senders. O upgrade é gratuito — você só paga pelo uso (mensagens enviadas/recebidas).

### Passo 2.1 — Acessar o console Twilio

1. Abra o navegador e acesse: **[console.twilio.com](https://console.twilio.com)**
2. Faça login com o email e senha da sua conta Twilio

### Passo 2.2 — Iniciar o upgrade

Na barra superior do console, você verá:

```
Trial: $15.295  [Upgrade]
```

1. Clique no botão **Upgrade** (em verde, no topo da página)
2. Você será direcionado para a página de billing

### Passo 2.3 — Informar dados de pagamento

1. Selecione o plano **Pay-as-you-go** (sem mensalidade)
2. Informe os dados do cartão de crédito
3. Clique em **Upgrade account**

> **Custo:** Não há mensalidade. Você paga apenas US$ 0,005 por mensagem enviada ou recebida. Para o volume de um consultório (~100 mensagens/mês), o custo é de aproximadamente **R$ 3 a R$ 5 por mês**.

---

## Parte 3 — Registrar o Número via Self Sign-up

### Passo 3.1 — Acessar WhatsApp Senders

Após o upgrade, no menu lateral esquerdo do console Twilio:

1. Clique em **Messaging** (ícone de balão de chat)
2. Clique em **Senders**
3. Clique em **WhatsApp Senders**

Ou acesse diretamente: `console.twilio.com/us1/develop/sms/senders/whatsapp-senders`

### Passo 3.2 — Criar novo sender

1. Clique no botão **Create new sender** (botão azul no canto superior direito)
2. A página "New Sender" abrirá

### Passo 3.3 — Selecionar o número próprio

Na seção **"1. Select a phone number to register"**:

1. Selecione a opção **Non-Twilio phone number** (número que não é do Twilio)
2. No campo de texto, digite o número no formato internacional:
   ```
   +5551999646586
   ```
3. Clique em **Continue**

### Passo 3.4 — Conectar com o Facebook/Meta

Na seção **"2. Link WhatsApp Business Account with your number"**:

1. Clique no botão **Continue with Facebook**
2. Uma janela pop-up do Meta abrirá no mesmo navegador

> ⚠️ **Importante:**
> - **Não feche** a janela pop-up do Meta
> - **Não compartilhe** a URL da janela pop-up com ninguém
> - **Mantenha as duas janelas abertas** (Twilio Console + pop-up Meta) no mesmo navegador

### Passo 3.5 — Login no Facebook

Na janela pop-up do Meta:

1. Faça login com sua conta do Facebook pessoal (a mesma vinculada ao seu Meta Business)
2. Se já estiver logado, clique em **Continue as [seu nome]**
3. Revise as permissões que o Twilio solicita
4. Clique em **Get started**

### Passo 3.6 — Configurar o Meta Business Portfolio

1. Selecione **Create a new Meta Business Portfolio** (se não tiver um) ou selecione um existente
2. Preencha as informações do consultório:
   - **Business name:** `Dr. Leonardo Zacher` (ou nome do consultório)
   - **Business email:** seu email profissional
   - **Website:** (opcional)
3. Clique em **Next**

### Passo 3.7 — Criar a conta WhatsApp Business (WABA)

1. Selecione **Create a new WhatsApp Business Account**
2. Preencha:

| Campo | Valor sugerido |
|---|---|
| **WhatsApp Business account name** | `Consultório Dr. Zacher` |
| **WhatsApp Business display name** | `Dr. Zacher — Exames` |
| **Category** | `Healthcare` |
| **Business description** | `Recebimento seguro de exames médicos via WhatsApp` |

3. Clique em **Next**

> **Sobre o Display Name:** Este é o nome que os pacientes verão quando receberem mensagens. O Meta revisa e pode rejeitar nomes que não sigam as diretrizes. Use o nome real do consultório ou médico.

### Passo 3.8 — Adicionar e verificar o número

1. Selecione **Add a new phone number**
2. Cole o número: `+5551999646586`
3. Selecione **Text message** como método de verificação
4. Clique em **Next**

**Você receberá um SMS** no número `+55 51 99964-6586` com um código de 6 dígitos.

5. Volte para a janela do **Twilio Console** — o código de verificação também aparecerá lá
6. Cole o código na janela pop-up do Meta
7. Clique em **Next**

### Passo 3.9 — Confirmar permissões do Twilio

1. A janela do Meta exibirá a página **"Review Twilio's access request"**
2. Revise as permissões solicitadas (gerenciamento de mensagens e WABA)
3. Clique em **Confirm**

### Passo 3.10 — Aguardar a conclusão

1. A janela pop-up do Meta fechará automaticamente
2. O Twilio Console processará o registro (pode levar alguns minutos)
3. A página atualizará automaticamente mostrando o novo sender registrado

**Registro concluído!** O número `+55 51 99964-6586` agora é um WhatsApp Business Sender oficial.

---

## Parte 4 — Configurar o Webhook no Twilio

Após o registro, é necessário apontar o Twilio para o portal:

### Passo 4.1 — Acessar as configurações do sender

1. No console Twilio, em **WhatsApp Senders**, clique no número recém-registrado
2. Clique em **Edit Sender**

### Passo 4.2 — Configurar a URL do webhook

No campo **"When a message comes in"**, insira:

```
https://examportal-ze9lozzd.manus.space/api/webhook/twilio
```

- **Method:** HTTP POST

Clique em **Save**.

---

## Parte 5 — Informar as Credenciais ao Manus

Após concluir o registro, me envie as seguintes informações para que eu atualize o código do portal:

| Informação | Onde encontrar no Twilio |
|---|---|
| **Account SID** | Console Twilio → Account Dashboard → Account Info |
| **Auth Token** | Console Twilio → Account Dashboard → Account Info (clique em "Show") |
| **Número registrado** | `+5551999646586` (confirmação) |

Com essas informações, eu atualizo as variáveis de ambiente do portal em menos de 10 minutos.

---

## Parte 6 — O que Muda no Sistema Após a Migração

| Antes (Sandbox) | Depois (Produção) |
|---|---|
| Número Twilio: `+1 415 523 8886` | Número próprio: `+55 51 99964-6586` |
| Paciente precisa enviar "join noon-store" | Paciente envia direto, sem código |
| Limite de 10 usuários no sandbox | Sem limite de usuários |
| Mensagens com aviso de sandbox | Mensagens profissionais do consultório |
| Gratuito (crédito de teste) | Pay-as-you-go (~R$ 3-5/mês) |

---

## Perguntas Frequentes

**O número do consultório pode continuar recebendo ligações normais?**  
Sim. O registro no WhatsApp Business API não afeta as ligações telefônicas normais. O número continua funcionando para chamadas de voz.

**Posso usar o mesmo número no WhatsApp Business App e na API ao mesmo tempo?**  
Não. O Meta não permite que um número esteja ativo no aplicativo WhatsApp Business e na API simultaneamente. Você precisa escolher um dos dois.

**Quanto tempo leva a aprovação do Meta?**  
Geralmente é instantânea após a verificação por SMS. Em casos raros, pode levar até 24 horas.

**O que acontece com os exames já recebidos no sandbox?**  
Os exames existentes no banco de dados continuam disponíveis no Dashboard. A migração não apaga dados — apenas muda o número de origem das novas mensagens.

**Preciso criar templates de mensagem no Meta?**  
Para as respostas automáticas de confirmação (enviadas dentro de 24h após o paciente enviar o exame), não é necessário template. Para mensagens iniciadas pelo médico fora da janela de 24h, será necessário criar um template de utilidade no Meta Business Manager.

---

## Checklist de Conclusão

- [ ] Número `+55 51 99964-6586` desvinculado do WhatsApp pessoal/Business App (se aplicável)
- [ ] Conta Twilio atualizada para conta paga (upgrade realizado)
- [ ] Número registrado como WhatsApp Business Sender no Twilio
- [ ] Webhook configurado: `https://examportal-ze9lozzd.manus.space/api/webhook/twilio`
- [ ] Account SID e Auth Token enviados ao Manus
- [ ] Manus atualizou as variáveis de ambiente do portal
- [ ] Teste de envio de exame pelo novo número realizado com sucesso
- [ ] Checkpoint salvo e nova versão publicada

---

*Documento elaborado por Manus AI para o Portal Seguro de Exames — Dr. Leonardo Zacher.*  
*Última atualização: 23 de fevereiro de 2026.*
