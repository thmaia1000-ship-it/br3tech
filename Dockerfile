# Stage 1: Compilacao do frontend React + servidor Nitro/TanStack Start com Bun
FROM oven/bun:1.2 AS builder

WORKDIR /app

# Copia manifestos de pacotes
COPY package.json bun.lock* ./

# Instala todas as dependencias
RUN bun install --frozen-lockfile || bun install

# Copia codigo-fonte
COPY . .

ENV NITRO_PRESET=node-server \
    NODE_ENV=production

# Compila o projeto com preset Node Server
RUN bun run build

# Stage 2: Runtime estavel Node.js 20 LTS para Render.com
FROM node:20-slim AS runner

WORKDIR /app

ENV NODE_ENV=production \
    PORT=8080 \
    HOST=0.0.0.0 \
    NITRO_HOST=0.0.0.0

COPY --from=builder /app ./

EXPOSE 8080

# Inicia o entrypoint Node conectado ao PostgreSQL (DATABASE_URL no Render)
CMD ["node", "start-server.js"]
