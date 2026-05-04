# ── Stage 1: Build (frontend + backend) ──────────────────────────────────────
FROM node:22-alpine AS builder

WORKDIR /app

# Instalar pnpm
RUN npm install -g pnpm@9

# Copiar arquivos de dependências E patches (necessário antes do pnpm install)
COPY package.json pnpm-lock.yaml ./
COPY patches/ ./patches/

# Instalar todas as dependências (incluindo devDependencies para o build)
RUN pnpm install --no-frozen-lockfile

# Copiar código fonte completo
COPY . .

# Variáveis de build do Vite (frontend)
ARG VITE_APP_TITLE=Portal\ de\ Exames
ARG VITE_APP_ID=
ARG VITE_APP_LOGO=

ENV VITE_APP_TITLE=$VITE_APP_TITLE
ENV VITE_APP_ID=$VITE_APP_ID
ENV VITE_APP_LOGO=$VITE_APP_LOGO

# Desabilitar integrações exclusivas do Manus no build (string vazia = modo VPS)
ENV VITE_OAUTH_PORTAL_URL=""
ENV VITE_FRONTEND_FORGE_API_URL=""
ENV VITE_FRONTEND_FORGE_API_KEY=""

# Build completo:
# - vite build → gera dist/public/ (frontend estático)
# - esbuild → gera dist/index.js (backend)
RUN pnpm build

# ── Stage 2: Production image ─────────────────────────────────────────────────
FROM node:22-alpine AS production

WORKDIR /app

RUN npm install -g pnpm@9

# Copiar arquivos de dependências E patches
COPY package.json pnpm-lock.yaml ./
COPY patches/ ./patches/

# Instalar TODAS as dependências (vite é necessário em runtime via import dinâmico)
# O esbuild usa --packages=external, então node_modules precisa estar presente
RUN pnpm install --no-frozen-lockfile

# Copiar artefatos do build:
# dist/ contém: dist/index.js (backend) + dist/public/ (frontend estático)
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/drizzle ./drizzle

# Porta da aplicação
EXPOSE 3000

# Iniciar o servidor compilado
CMD ["node", "dist/index.js"]
