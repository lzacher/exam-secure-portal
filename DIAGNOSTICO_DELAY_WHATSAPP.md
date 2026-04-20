# Diagnóstico de Delay no WhatsApp — Portal Seguro de Exames

**Data:** Abril/2026  
**Branch de experimentos:** `feature/sprint2`  
**Versão estável (revertida):** checkpoint `4ef032b9` — Dashboard simplificado com Logs de Auditoria

---

## Problema Relatado

Após o paciente enviar um arquivo pelo WhatsApp, o sistema demorava **25-60 segundos** para enviar a mensagem de confirmação "Deseja enviar mais arquivos?". Em alguns testes, a mensagem não chegava e o paciente precisava enviar outra mensagem para "forçar" a resposta.

---

## Arquitetura do Fluxo (versão estável)

```
Paciente envia arquivo
        ↓
Twilio dispara POST /api/webhook/twilio
        ↓
Servidor responde TwiML vazio (< 1ms)
        ↓
setImmediate (background):
  ├── processExam (download Twilio + AES-256 + S3 + email)  ← PARALELO
  └── registerFileArrival (debounce DEBOUNCE_MS)
            ↓ após debounce
        twilioClient.messages.create (REST API)
            ↓
        Paciente recebe "Deseja enviar mais arquivos?"
```

---

## Tentativas de Otimização Realizadas (todas sem sucesso definitivo)

### 1. Ajuste do DEBOUNCE_MS
| Valor testado | Resultado |
|---|---|
| 4000ms (original) | Delay perceptível (~5s) |
| 1500ms | Melhora inicial relatada |
| 1000ms | Sem melhora significativa |
| 800ms | Sem melhora significativa |

**Conclusão:** O debounce não era o gargalo principal.

---

### 2. Opção B — Remoção do envio de e-mail com anexo (Resend)

**Hipótese:** O Resend enviando o arquivo em anexo (~20-30s para PDFs grandes) era o gargalo.

**O que foi feito:**
- Forçado `withAttachment = false` no `processExam`
- Posteriormente removido completamente o bloco de envio de e-mail do `processExam`
- Removidos imports do Resend, `getDoctorConfig` e `countExamsByPhone`

**Resultado:** Melhora inicial relatada pelo usuário ("delay ficou pequeno"), mas em teste posterior com 1 arquivo o delay voltou a ser > 1 minuto.

**Conclusão:** O e-mail contribuía para o delay mas não era o único culpado.

---

### 3. Opção C — Download adiado (sob demanda no Dashboard)

**Hipótese:** O download do arquivo do Twilio (~5-30s dependendo do tamanho e latência) era o gargalo principal.

**O que foi feito:**
- Adicionado campo `twilioMediaUrl` na tabela `exams` (schema + migração)
- Adicionado status `pending_download` no enum `clinicalStatus`
- Criada função `registerExam` (substitui `processExam`): salva apenas metadados + URL do Twilio, sem download
- Criada função `processExamOnDemand`: download + criptografia + S3, chamada quando médico clica em baixar
- Atualizado `webhookTwilio.ts` para usar `registerExam`
- Atualizado `routers.ts`: `getFileData` chama `processExamOnDemand` antes de descriptografar
- Atualizado `Patients.tsx` com status "Ag. Download"

**Resultado:** Sem melhora. O delay continuou em produção.

**Conclusão:** O download do arquivo não era o gargalo (já estava em paralelo com o debounce).

---

### 4. Singleton do cliente Twilio

**Hipótese:** Instanciar `twilio(sid, token)` a cada webhook forçava nova conexão HTTPS (~5-30s).

**O que foi feito:**
- Criado padrão singleton `getTwilioClient()` — instancia uma vez no startup e reutiliza

**Resultado:** Sem melhora mensurável em produção.

---

### 5. Correção de condição de corrida (estado waiting_more)

**Hipótese:** O estado `waiting_more` era salvo após o debounce, então se o paciente enviasse texto antes, o servidor processava como estado `ready`.

**O que foi feito:**
- Movido `upsertPatientSession({ sessionState: "waiting_more" })` para antes do debounce

**Resultado:** Correto do ponto de vista lógico, mas não resolveu o delay.

---

### 6. Correção de await antes do res.send

**Hipótese:** O `upsertPatientSession` com `await` antes do `res.send` fazia o Twilio esperar o banco, podendo causar timeout e reenvio do webhook.

**O que foi feito:**
- Movido `upsertPatientSession` para dentro do `setImmediate` (após o `res.send`)
- TwiML vazio agora é enviado sem nenhum `await` antes

**Resultado:** Sem melhora reportada pelo usuário.

---

### 7. Logs de timestamp e auditoria (implementados e mantidos)

**O que foi feito:**
- Adicionados logs `[TIMING]` em cada etapa do `processExam` e `webhookTwilio`
- Adicionados novos `action` types no schema de auditoria para toda a conversa WhatsApp
- Criado helper `logConversation` no `db.ts`
- Atualizada aba Logs de Auditoria com filtro por categoria e coluna de tempo decorrido

**Resultado:** Os logs de produção não são acessíveis pelo sandbox de desenvolvimento (o webhook é chamado pelo Twilio diretamente no servidor de produção). Não foi possível coletar dados reais de timing.

---

## Hipóteses Não Testadas (próximos passos)

1. **Cold start do servidor:** O servidor pode estar hibernando e acordando quando o webhook chega, adicionando ~10-30s de cold start. **Teste:** enviar um arquivo logo após outro (servidor "quente") e comparar com o primeiro envio do dia.

2. **Latência de rede Twilio → servidor Manus:** O servidor da Manus pode estar em região diferente dos servidores do Twilio, adicionando latência na chamada REST `messages.create`. **Teste:** verificar a região do servidor Manus nas configurações de deployment.

3. **Retry automático do Twilio:** O Twilio reenvia o webhook se não receber resposta em 15s. Se o servidor estiver lento, pode haver múltiplos webhooks simultâneos para o mesmo arquivo. **Teste:** verificar no painel do Twilio (Console → Monitor → Logs) se há retries para os webhooks com delay.

4. **Throttling do Twilio WhatsApp Business:** O Twilio pode estar limitando a taxa de envio de mensagens de saída. **Teste:** verificar no painel do Twilio se há erros de rate limiting nos logs de mensagens de saída.

5. **Latência do banco TiDB:** O banco remoto pode ter latência alta em horários de pico, fazendo as queries demorarem mais. **Teste:** adicionar logs de timing nas queries do banco para medir o tempo de cada operação.

6. **Logs de produção via serviço externo:** Configurar Logtail, Papertrail ou similar para capturar os logs `[TIMING]` do servidor de produção em tempo real — única forma de diagnosticar com dados reais.

---

## Melhorias Implementadas (mantidas na versão estável)

Apesar de não resolverem o delay, estas melhorias foram implementadas e estão na versão estável:

- **Dashboard simplificado:** aba Pacientes com lista agrupada, ações inline (visualizar/baixar/remover), dropdown de status
- **Logs de Auditoria preservados** (conformidade LGPD)
- **Aviso PostCSS corrigido** (import duplicado do Google Fonts removido)

---

## Versões dos Checkpoints (referência)

| Versão | Descrição | Estado |
|---|---|---|
| `4ef032b9` | **Dashboard simplificado + Logs de Auditoria (LGPD)** | ✅ **ESTÁVEL** |
| `8551108f` | Debounce 1,5s → 800ms | Experimento |
| `ad7cccb1` | Opção B: e-mail sem anexo | Experimento |
| `f696a11f` | E-mail completamente removido | Experimento |
| `9ee13130` | Opção C: download sob demanda | Experimento |
| `7dec7a49` | Singleton cliente Twilio | Experimento |
| `85f556c8` | Estado waiting_more antes do debounce | Experimento |
| `e9393eb7` | Logs de conversa WhatsApp na auditoria | Experimento |
| `b9912353` | TwiML vazio sem await antes do res.send | Experimento |
