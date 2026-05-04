# Documentação — MedSuite

Esta pasta contém a documentação técnica do projeto MedSuite.

## Arquitetura

| Arquivo | Descrição |
|---|---|
| `arquitetura-vps.png` | Diagrama visual da arquitetura na VPS Hostinger |
| `arquitetura-vps.d2` | Arquivo fonte do diagrama (formato [D2](https://d2lang.com/)) |

### Visão Geral da Arquitetura

O MedSuite é hospedado em uma **VPS Hostinger KVM 4** (Ubuntu 24.04) com 4 containers Docker:

- **medsuite-app** — Node.js 22 + Express 4 + tRPC 11 + Drizzle ORM (porta 3000)
- **medsuite-mysql** — MySQL 8.0 (porta 3306)
- **medsuite-minio** — MinIO S3 compatível para armazenamento de exames (porta 9000)
- **traefik** — Reverse proxy com TLS/HTTPS automático via Let's Encrypt (porta 443)

### Fluxo Principal

1. Paciente envia PDF/JPG via WhatsApp para o número Twilio
2. Twilio dispara webhook POST para `/api/webhook/twilio` (HTTPS + HMAC-SHA1)
3. App baixa o arquivo do Twilio, criptografa com AES-256-GCM e salva no MinIO
4. App responde ao paciente via TwiML em ~1-2 segundos
5. Médico acessa o dashboard (email/senha + JWT), visualiza e baixa os exames via URL presignada (válida 1h)

### Para regenerar o diagrama

```bash
manus-render-diagram docs/arquitetura-vps.d2 docs/arquitetura-vps.png
```
