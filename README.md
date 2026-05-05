# MedSuite — Portal Seguro de Exames

Sistema de recebimento e gerenciamento de exames médicos enviados via WhatsApp Business (Twilio). Os arquivos são criptografados com AES-256-GCM e armazenados no MinIO local. O médico acessa e gerencia os exames pelo dashboard web.

> **Versão atual:** v1.5.3 — branch `feature/vps-ready`  
> **Ambiente de produção:** VPS Hostinger (`srv1633059.hstgr.cloud`)

---

## Índice

1. [Visão Geral](#visão-geral)
2. [Arquitetura](#arquitetura)
3. [Stack Tecnológica](#stack-tecnológica)
4. [Estrutura de Arquivos](#estrutura-de-arquivos)
5. [Fluxo de Dados](#fluxo-de-dados)
6. [Variáveis de Ambiente](#variáveis-de-ambiente)
7. [Instalação na VPS](#instalação-na-vps)
8. [Comandos Úteis](#comandos-úteis)
9. [Jobs Agendados (Cron)](#jobs-agendados-cron)
10. [Banco de Dados](#banco-de-dados)
11. [Segurança](#segurança)
12. [Acesso ao Dashboard](#acesso-ao-dashboard)
13. [Itens Pendentes / Roadmap](#itens-pendentes--roadmap)

---

## Visão Geral

O paciente envia exames (PDF, JPG ou PNG) pelo WhatsApp para o número do consultório. O sistema recebe os arquivos via webhook Twilio, registra no banco de dados e os baixa automaticamente após 5 minutos. Cada arquivo é criptografado com AES-256-GCM antes de ser armazenado no MinIO. O médico acessa o dashboard web para visualizar, baixar ou excluir os exames.

O sistema foi desenvolvido com conformidade à **LGPD**: os dados pessoais dos pacientes são protegidos por criptografia em repouso, e os arquivos podem ser excluídos automaticamente após um período configurável.

---

## Arquitetura

```
Paciente (WhatsApp)
        │
        ▼
   Twilio API
        │  webhook POST /api/webhook/twilio
        ▼
  ┌─────────────────────────────────────────────────────┐
  │                VPS Hostinger                        │
  │                                                     │
  │  Traefik (reverse proxy + TLS Let's Encrypt)        │
  │        │                                            │
  │        ▼                                            │
  │  medsuite-app (Node.js + Express + tRPC)            │
  │   ├── Webhook Twilio → registra exame no banco      │
  │   ├── Cron (5min) → baixa, criptografa, salva S3    │
  │   └── Dashboard React → médico visualiza exames     │
  │        │                    │                       │
  │        ▼                    ▼                       │
  │  medsuite-mysql          medsuite-minio             │
  │  (MySQL 8 — metadados)   (MinIO — arquivos AES-256) │
  └─────────────────────────────────────────────────────┘
        │
        ▼
   Médico (Dashboard Web)
```

O diagrama completo em formato D2 está disponível em [`docs/arquitetura-vps.d2`](docs/arquitetura-vps.d2) e a imagem renderizada em [`docs/arquitetura-vps.png`](docs/arquitetura-vps.png).

---

## Stack Tecnológica

| Camada | Tecnologia | Versão |
|---|---|---|
| Runtime | Node.js | 22 (Alpine) |
| Linguagem | TypeScript | 5.x |
| Framework backend | Express | 4.x |
| API type-safe | tRPC | 11.x |
| ORM | Drizzle ORM | — |
| Banco de dados | MySQL | 8.0 |
| Armazenamento de arquivos | MinIO (S3-compatível) | latest |
| SDK S3 | AWS SDK v3 (`@aws-sdk/client-s3`) | — |
| Frontend | React | 19 |
| Estilização | Tailwind CSS | 4.x |
| Build frontend | Vite | — |
| WhatsApp / SMS | Twilio | — |
| Autenticação | JWT + bcrypt (login local) | — |
| Containerização | Docker + Docker Compose | — |
| Reverse proxy / TLS | Traefik | — |

---

## Estrutura de Arquivos

```
exam-secure-portal/
├── client/                     # Frontend React
│   ├── src/
│   │   ├── pages/
│   │   │   ├── Home.tsx        # Página pública (instruções ao paciente)
│   │   │   ├── Patients.tsx    # Dashboard — lista de pacientes e exames
│   │   │   ├── AuditLogs.tsx   # Logs de auditoria
│   │   │   └── Settings.tsx    # Configurações do sistema
│   │   ├── components/         # Componentes reutilizáveis (shadcn/ui)
│   │   └── App.tsx             # Roteamento principal
├── server/
│   ├── routers.ts              # Procedures tRPC (API)
│   ├── db.ts                   # Helpers de banco de dados (Drizzle)
│   ├── examService.ts          # Lógica de processamento de exames
│   ├── storage.ts              # Helpers S3/MinIO (storagePut/Get/Delete)
│   ├── cron.ts                 # Jobs agendados (download automático + limpeza)
│   ├── webhookTwilio.ts        # Receptor do webhook Twilio
│   └── _core/
│       ├── localAuth.ts        # Autenticação local (VPS) — login por email/senha
│       ├── index.ts            # Ponto de entrada do servidor
│       └── env.ts              # Variáveis de ambiente validadas
├── drizzle/
│   ├── schema.ts               # Definição das tabelas e enums
│   └── migrations/             # Migrações geradas pelo Drizzle Kit
├── docs/
│   ├── arquitetura-vps.png     # Diagrama de arquitetura (imagem)
│   ├── arquitetura-vps.d2      # Diagrama de arquitetura (fonte D2)
│   └── README.md               # Documentação técnica complementar
├── Dockerfile                  # Build multi-stage (builder + production)
├── .env.example                # Modelo de variáveis de ambiente (sem valores reais)
└── docker-compose.yml          # Orquestração dos containers na VPS
```

> **Nota:** O arquivo `docker-compose.yml` e o `medsuite.env` (com os valores reais) ficam em `/docker/medsuite/` na VPS, **fora** do repositório Git.

---

## Fluxo de Dados

### Recebimento de exame

1. O paciente envia um arquivo (PDF/JPG/PNG) pelo WhatsApp.
2. O Twilio recebe a mídia e faz um POST no webhook `/api/webhook/twilio`.
3. O webhook registra o exame no banco com `status = received` e salva a URL temporária do Twilio (`twilioMediaUrl`).
4. O Twilio recebe a resposta TwiML imediata: *"✅ Exame recebido com sucesso!"*

### Download automático (cron)

5. A cada **5 minutos**, o cron verifica exames com `status = received`, `s3Key = NULL` e `twilioMediaUrl` preenchida, criados há mais de **5 minutos**.
6. Para cada exame encontrado, o cron:
   - Marca como `downloading` (evita processamento duplo)
   - Baixa o arquivo da URL do Twilio
   - Criptografa com **AES-256-GCM** usando a `ENCRYPTION_KEY`
   - Faz upload do arquivo criptografado para o **MinIO**
   - Atualiza o banco: `status = sent`, `clinicalStatus = downloaded`, `s3Key` preenchida

### Visualização pelo médico

7. O médico acessa o dashboard e clica em **Visualizar** ou **Baixar**.
8. O servidor gera uma URL presignada do MinIO (válida por 1 hora).
9. O arquivo é descriptografado em memória e servido ao navegador.

---

## Variáveis de Ambiente

O arquivo `.env.example` na raiz do repositório lista todas as variáveis com descrição. Na VPS, os valores reais ficam em `/docker/medsuite/medsuite.env` (nunca versionado no Git).

| Variável | Descrição | Obrigatória |
|---|---|---|
| `NODE_ENV` | `production` na VPS | Sim |
| `PORT` | Porta do servidor Node.js (padrão: `3000`) | Sim |
| `DATABASE_URL` | String de conexão MySQL (`mysql://user:pass@host:3306/db`) | Sim |
| `JWT_SECRET` | Segredo para assinar cookies de sessão (mín. 64 chars hex) | Sim |
| `ENCRYPTION_KEY` | Chave AES-256-GCM — **exatamente 64 chars hex** (32 bytes) | Sim |
| `TWILIO_ACCOUNT_SID` | Account SID do Twilio (começa com `AC`) | Sim |
| `TWILIO_AUTH_TOKEN` | Auth Token do Twilio | Sim |
| `TWILIO_WHATSAPP_FROM` | Número WhatsApp Twilio (`whatsapp:+55...`) | Sim |
| `S3_ENDPOINT` | Endpoint MinIO (`http://minio:9000` dentro do Docker) | Sim |
| `S3_BUCKET` | Nome do bucket MinIO (`medsuite-exams`) | Sim |
| `S3_ACCESS_KEY_ID` | Usuário root do MinIO | Sim |
| `S3_SECRET_ACCESS_KEY` | Senha root do MinIO | Sim |
| `S3_REGION` | Região S3 (`us-east-1` para MinIO) | Sim |
| `S3_FORCE_PATH_STYLE` | `true` (obrigatório para MinIO) | Sim |
| `MYSQL_ROOT_PASSWORD` | Senha root do MySQL (usado pelo Docker Compose) | Sim |
| `MYSQL_PASSWORD` | Senha do usuário `medsuite` no MySQL | Sim |
| `MINIO_ROOT_USER` | Usuário admin do MinIO | Sim |
| `MINIO_ROOT_PASSWORD` | Senha admin do MinIO | Sim |
| `OWNER_NAME` | Nome exibido no dashboard | Não |
| `WEBHOOK_BASE_URL` | URL base do servidor (`https://srv1633059.hstgr.cloud`) | Não |

**Geração de chaves seguras:**

```bash
# ENCRYPTION_KEY (64 chars hex = 32 bytes = 256 bits)
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"

# JWT_SECRET (128 chars hex = 64 bytes)
node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"
```

---

## Instalação na VPS

### Pré-requisitos

- VPS com Ubuntu 22.04+
- Docker e Docker Compose instalados
- Domínio apontando para o IP da VPS (para TLS via Traefik)
- Conta Twilio com número WhatsApp Business ativo

### Passo a passo

**1. Clonar o repositório na VPS**

```bash
ssh root@SEU_IP_VPS
mkdir -p /docker/medsuite
cd /docker/medsuite
git clone https://github.com/lzacher/exam-secure-portal.git app
cd app
git checkout feature/vps-ready
```

**2. Criar o arquivo de variáveis de ambiente**

```bash
cd /docker/medsuite
cp app/.env.example medsuite.env
# Editar medsuite.env com os valores reais
nano medsuite.env

# Criar symlink para que o Docker Compose leia automaticamente
python3 -c "import os; os.symlink('/docker/medsuite/medsuite.env', '/docker/medsuite/.env')"
```

> **Atenção:** O symlink `.env` é necessário para que o `docker compose` leia as variáveis sem precisar do flag `--env-file`. Ele é perdido se o diretório for recriado — recriar com o comando acima se necessário.

**3. Copiar o docker-compose.yml**

O `docker-compose.yml` da VPS fica em `/docker/medsuite/docker-compose.yml`. Ele **não** está no repositório Git pois contém configurações específicas da infraestrutura (labels do Traefik, volumes, etc.). Mantenha uma cópia de segurança deste arquivo.

**4. Fazer o build da imagem Docker**

```bash
cd /docker/medsuite/app
docker build -t medsuite-app:latest .
```

**5. Subir os containers**

```bash
cd /docker/medsuite
docker compose up -d
```

**6. Verificar se está tudo rodando**

```bash
docker ps
# Deve mostrar: medsuite-app, medsuite-mysql, medsuite-minio (todos healthy)
```

**7. Configurar o webhook no Twilio**

No painel do Twilio, configurar o webhook do número WhatsApp para:

```
https://SEU_DOMINIO/api/webhook/twilio
Método: HTTP POST
```

---

## Comandos Úteis

### Containers

```bash
# Ver status de todos os containers
docker ps

# Ver logs do app em tempo real
docker logs -f medsuite-app

# Ver logs filtrados por categoria
docker logs medsuite-app 2>&1 | grep -E 'AutoDownload|Cron|error'

# Reiniciar apenas o app (após rebuild)
cd /docker/medsuite && docker compose up -d --force-recreate app

# Rebuild completo da imagem
cd /docker/medsuite/app && docker build -t medsuite-app:latest .

# Parar todos os containers
cd /docker/medsuite && docker compose down
```

> **Importante:** Após qualquer `--force-recreate`, verificar se o symlink `.env` ainda existe:
> ```bash
> ls -la /docker/medsuite/.env
> # Se não existir, recriar:
> python3 -c "import os; os.symlink('/docker/medsuite/medsuite.env', '/docker/medsuite/.env')"
> ```

### Banco de dados

```bash
# Acessar o MySQL
docker exec -it medsuite-mysql mysql -umedsuite -pSENHA_AQUI medsuite

# Listar exames recentes
docker exec medsuite-mysql mysql -umedsuite -pSENHA medsuite \
  -se 'SELECT id, patientName, status, clinicalStatus, s3Key IS NOT NULL as tem_arquivo FROM exams ORDER BY id DESC LIMIT 10;' 2>/dev/null

# Verificar exames pendentes de download
docker exec medsuite-mysql mysql -umedsuite -pSENHA medsuite \
  -se "SELECT id, patientName, createdAt FROM exams WHERE status='received' AND s3Key IS NULL;" 2>/dev/null
```

### Atualizar o código

```bash
cd /docker/medsuite/app
git pull origin feature/vps-ready
docker build -t medsuite-app:latest . > /tmp/docker-build.log 2>&1
# Aguardar o build terminar (verificar com: tail -5 /tmp/docker-build.log)
cd /docker/medsuite && docker compose up -d --force-recreate app
# Recriar symlink se necessário (ver nota acima)
```

---

## Jobs Agendados (Cron)

O servidor executa três jobs automáticos definidos em `server/cron.ts`:

| Job | Frequência | Descrição |
|---|---|---|
| **AutoDownload** | A cada 5 minutos | Baixa exames com `status=received` criados há mais de 5 minutos, criptografa e salva no MinIO |
| **Cleanup** | Diariamente às 03:00 BRT | Deleta arquivos S3 de exames concluídos há mais de N dias (configurável no dashboard) |
| **KeepAlive** | A cada 4 minutos | Faz ping no próprio servidor para evitar hibernação |

O threshold do AutoDownload está em **5 minutos** (variável `AUTO_DOWNLOAD_AFTER_MINUTES` em `server/cron.ts`). Este valor foi reduzido de 30 para 5 minutos durante os testes — ajustar conforme necessidade.

---

## Banco de Dados

### Tabelas principais

| Tabela | Descrição |
|---|---|
| `users` | Usuários do dashboard (médico/admin) |
| `exams` | Exames recebidos — metadados, status, chave S3 |
| `patient_sessions` | Sessões de conversa WhatsApp por número de telefone |
| `audit_logs` | Log de auditoria de todas as ações |
| `doctor_config` | Configurações do sistema (dias de retenção, etc.) |

### Status dos exames (`status`)

| Valor | Descrição |
|---|---|
| `received` | Exame registrado, aguardando download do Twilio |
| `downloading` | Download em andamento (cron ou sob demanda) |
| `sent` | Arquivo baixado, criptografado e salvo no MinIO |
| `error` | Falha no processamento (mensagem em `errorMessage`) |

### Status clínico (`clinicalStatus`)

| Valor | Descrição |
|---|---|
| `received` | Exame recebido, ainda não baixado |
| `downloaded` | Arquivo disponível no MinIO |
| `pending` | Aguardando revisão médica |
| `in_review` | Em análise pelo médico |
| `completed` | Exame concluído / respondido |

### Migrações

```bash
# Aplicar migrações (a partir da raiz do projeto)
pnpm db:push
```

---

## Segurança

**Criptografia em repouso:** todos os arquivos de exame são criptografados com **AES-256-GCM** antes de serem armazenados no MinIO. A chave (`ENCRYPTION_KEY`) e o IV são únicos por arquivo. Sem a `ENCRYPTION_KEY`, os arquivos armazenados são ilegíveis.

**Autenticação:** o dashboard usa autenticação local (email + senha com bcrypt). O token de sessão é um JWT assinado com `JWT_SECRET`, armazenado em cookie HttpOnly.

**Rede:** o MinIO e o MySQL não expõem portas para fora da rede Docker interna (`medsuite-net`). Apenas o app (porta 3000) e o Traefik (portas 80/443) são acessíveis externamente.

**LGPD:** os dados pessoais dos pacientes (nome, CPF, telefone) são armazenados apenas no banco. Os arquivos de exame ficam criptografados no MinIO. A deleção automática configura o prazo de retenção dos arquivos.

> **Aviso crítico:** A perda da `ENCRYPTION_KEY` torna **irrecuperáveis** todos os arquivos criptografados. Mantenha backup seguro desta chave em um cofre de senhas (Bitwarden, 1Password, etc.).

---

## Acesso ao Dashboard

| Campo | Valor |
|---|---|
| **URL** | `https://srv1633059.hstgr.cloud` |
| **E-mail** | `admin@medsuite.local` |
| **Senha** | *(armazenada no cofre de senhas)* |

---

## Itens Pendentes / Roadmap

- [ ] **Tela de troca de senha** no dashboard (sem acesso direto ao banco)
- [ ] **Domínio próprio** com Traefik + Let's Encrypt (ex: `medsuite.seudominio.com.br`)
- [ ] **Backup automático do MinIO** para storage externo (Backblaze B2 ou similar)
- [ ] **Notificação ao médico** por WhatsApp ou e-mail ao receber novo exame
- [ ] **Ajustar threshold do AutoDownload** de 5 para 30 minutos após conclusão dos testes
- [ ] **Múltiplos usuários** com diferentes níveis de acesso (médico / recepcionista)
- [ ] **Relatórios** de exames recebidos por período

---

## Branches

| Branch | Descrição |
|---|---|
| `main` | Versão para deploy no Manus Cloud (usa OAuth Manus + storage proxy) |
| `feature/vps-ready` | **Versão para VPS Hostinger** — usa login local + MinIO + Docker |

O branch `feature/vps-ready` é o que está em produção na VPS. O `main` mantém a versão compatível com o ambiente Manus para desenvolvimento.
