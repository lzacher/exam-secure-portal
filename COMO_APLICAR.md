# Como aplicar o branch Exam-secureCPF

## Arquivos modificados / criados

| Arquivo | Ação | Destino no repositório |
|---|---|---|
| `cpfService.ts` | **Novo** | `server/cpfService.ts` |
| `webhookTwilio.ts` | **Substituir** | `server/webhookTwilio.ts` |
| `schema.ts` | **Substituir** | `drizzle/schema.ts` |
| `.env.example` | **Substituir** | `.env.example` |

---

## Opção 1 — Via terminal (recomendado para VPS)

```bash
# 1. Na VPS, entre na pasta do repositório
cd /docker/medsuite/app

# 2. Crie o branch a partir do feature/vps-ready
git checkout feature/vps-ready
git checkout -b Exam-secureCPF

# 3. Copie os arquivos gerados para os destinos corretos
#    (faça upload dos arquivos para a VPS antes via scp ou sftp)
cp cpfService.ts     server/cpfService.ts
cp webhookTwilio.ts  server/webhookTwilio.ts
cp schema.ts         drizzle/schema.ts
cp .env.example      .env.example

# 4. Adicione FONTEDATA_API_KEY ao seu medsuite.env
echo "FONTEDATA_API_KEY=fd_live_xxxxxxxxxxxxxxxx" >> /docker/medsuite/medsuite.env

# 5. Aplique a migração do banco de dados (adiciona cpfVerified e cpfApiName)
pnpm db:push

# 6. Faça o commit
git add server/cpfService.ts server/webhookTwilio.ts drizzle/schema.ts .env.example
git commit -m "feat: validação CPF via FonteData com saudação pelo nome oficial"

# 7. Rebuild e restart do container
docker build -t medsuite-app:latest .
cd /docker/medsuite && docker compose up -d --force-recreate app
```

---

## Opção 2 — Via GitHub web (sem terminal)

1. No GitHub, abra o repositório `exam-secure-portal`
2. Selecione o branch `feature/vps-ready` no dropdown
3. Clique em **"..."** → **"Create branch"** → digite `Exam-secureCPF`
4. Para cada arquivo:
   - Navegue até o destino (ex: `server/webhookTwilio.ts`)
   - Clique no ícone de lápis ✏️
   - Selecione todo o conteúdo (Ctrl+A) e cole o novo código
   - Clique em **"Commit changes"** → **"Commit directly to Exam-secureCPF"**
5. Para o arquivo novo `server/cpfService.ts`:
   - Vá para a pasta `server/`
   - Clique em **"Add file"** → **"Create new file"**
   - Nome: `cpfService.ts`
   - Cole o conteúdo
   - Commit no branch `Exam-secureCPF`

---

## Migração do banco de dados

O `schema.ts` adiciona dois novos campos à tabela `patient_sessions`:

```sql
-- Equivalente SQL (aplicado automaticamente pelo pnpm db:push)
ALTER TABLE patient_sessions
  ADD COLUMN cpfVerified INT DEFAULT 0,
  ADD COLUMN cpfApiName  VARCHAR(256);
```

Sessões existentes receberão `cpfVerified = 0` e `cpfApiName = NULL` — comportamento correto.

---

## Variáveis de ambiente necessárias

Adicione ao seu `medsuite.env` (VPS) ou `.env` (local):

```env
# API FonteData — consulta CPF na Receita Federal
FONTEDATA_API_KEY=fd_live_xxxxxxxxxxxxxxxx

# URL base para validação de assinatura Twilio (se não existia antes)
WEBHOOK_BASE_URL=https://srv1633059.hstgr.cloud
```

---

## Fluxo de conversa — antes e depois

### Antes (agente v2)
```
Bot  → "Qual seu nome completo?"
User → "Maria Silva"
Bot  → "Obrigado, Maria! Qual seu CPF?"
User → "123.456.789-00"
Bot  → "CPF confirmado! Pode enviar o exame."
```

### Depois (agente v3 — Exam-secureCPF)
```
Bot  → "Envie seus 11 números do CPF."
User → "12345678900"
Bot  → "✅ Identidade confirmada! Olá, Sr./Sra. Maria Silva! Pode enviar o exame."
```

---

## Fallback sem API

Se `FONTEDATA_API_KEY` não estiver configurada **ou** a API estiver fora do ar:
- O CPF é validado apenas localmente (mod-11)
- O bot confirma o CPF sem saudação personalizada
- O sistema continua funcionando normalmente
- Nenhum erro é exposto ao paciente
