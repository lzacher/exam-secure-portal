# Script para Abertura de Ticket de Suporte — Twilio WhatsApp Sender

**Usar este documento se o número `+55 51 99964-6586` continuar com status "Offline" após 48 horas do registro.**

Data do registro: 25/02/2026
Verificar novamente em: 27/02/2026

---

## Como Abrir o Ticket

1. Acesse [help.twilio.com](https://help.twilio.com)
2. Faça login com a conta Twilio (`My first Twilio account`)
3. Clique em **"Submit a request"** (botão no canto superior direito)
4. Selecione a categoria: **"WhatsApp"**
5. Subcategoria: **"WhatsApp Sender Registration"**
6. Preencha os campos com as informações abaixo

---

## Informações para Preencher no Ticket

### Subject (Assunto)
```
WhatsApp Sender Offline after 48h — Number +5551999646586 pending Meta approval
```

### Description (Descrição) — Copie e cole exatamente o texto abaixo

```
Hello Twilio Support Team,

I registered a WhatsApp Business Sender on 02/25/2026 and the sender status 
has remained "Offline" for more than 48 hours. I need assistance to verify 
the approval status with Meta and resolve the issue.

--- Account Details ---

Twilio Account: My first Twilio account
WhatsApp Number: +5551999646586
Business Display Name: Dr. Zacher Urologista
Country: Brazil (BR)
Registration Date: February 25, 2026

--- Meta Account Details ---

WhatsApp Business Account ID (WABA ID): 21407027466709830
Meta Business Manager ID: 654381733305489

--- Current Status ---

Sender Status in Twilio Console: Offline
Quality Rating: Unavailable
Throughput: 80 MPS

--- Steps Already Completed ---

1. Upgraded Twilio account from Trial to paid plan
2. Registered the number as a Non-Twilio WhatsApp Sender
3. Connected Facebook account via OAuth — received confirmation: 
   "Sua conta está conectada a Twilio, Inc"
4. The WhatsApp Business App account for this number was deleted 
   before registration, as required by Twilio
5. Meta Business Manager shows the number as "Não verificado" 
   (Not Verified) in the WhatsApp Manager

--- Questions ---

1. What is the current approval status of this number with Meta?
2. Is there any action required on our side to complete the approval?
3. Is the "Não verificado" (Not Verified) status in Meta preventing 
   the sender from going Online?
4. What is the expected timeline for the sender to become active?

--- Application Context ---

This WhatsApp sender is being used for a medical exam portal where 
patients send exam files via WhatsApp and doctors review them through 
a secure web dashboard. The use case is: receiving inbound messages 
(PDF/image files) from patients and sending automated confirmation 
replies and doctor responses.

Webhook URL configured: https://examportal-ze9lozzd.manus.space/api/webhook/twilio

Please advise on the next steps to resolve this issue.

Thank you,
Leonardo Zacher
Dr. Zacher Urologista
Porto Alegre, RS, Brazil
```

---

## Informações de Prioridade

Ao preencher o ticket, selecione:

| Campo | Valor |
|---|---|
| **Priority** | High |
| **Product** | Messaging — WhatsApp |
| **Issue type** | Sender Registration |

---

## O que Esperar Após Abrir o Ticket

| Prazo | O que acontece |
|---|---|
| 0–4 horas | Confirmação automática do ticket por email |
| 4–24 horas | Resposta inicial do suporte Twilio |
| 24–72 horas | Twilio contata o Meta diretamente para verificar o status |
| Após resolução | Status muda para "Connected" no console Twilio |

---

## Informações Adicionais para o Suporte (se solicitadas)

**Account SID:** Disponível em console.twilio.com → Account Info → Account SID

**Auth Token:** Disponível em console.twilio.com → Account Info → Auth Token

**Messaging Service SID:** `MGfc602838b880bfb8d6eb83b3c6acb263`
(Messaging Service "Portal Exame Seguro" criado em 25/02/2026)

---

## Alternativa — Suporte via Chat (mais rápido)

O Twilio oferece suporte via chat em tempo real para contas pagas:

1. Acesse [console.twilio.com](https://console.twilio.com)
2. Clique no ícone de **"?"** (Help) no canto superior direito
3. Selecione **"Chat with us"** ou **"Contact Support"**
4. Use as informações acima para descrever o problema

O suporte via chat geralmente responde em menos de 30 minutos durante o horário comercial dos EUA (9h–18h EST / 11h–20h horário de Brasília).

---

*Documento gerado em 25/02/2026 — Portal Seguro de Exames v1.2.0*
