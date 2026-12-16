# syntax=docker/dockerfile:1

FROM node:22-alpine AS base

# Stage 1: Dependencies
FROM base AS deps
RUN apk add --no-cache libc6-compat
WORKDIR /app

ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
RUN corepack enable

RUN apk add --no-cache git
COPY package.json pnpm-lock.yaml* pnpm-workspace.yaml ./
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
    pnpm install --frozen-lockfile --ignore-scripts

# Stage 2: Development
FROM deps AS dev
WORKDIR /app
COPY . .
ENV HOSTNAME="0.0.0.0"

# Stage 3: Builder
FROM base AS builder
WORKDIR /app

ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
RUN corepack enable

COPY --from=deps /app/node_modules ./node_modules
COPY . .

# Variáveis públicas entram no bundle do cliente durante o next build.
ARG NEXT_PUBLIC_APP_URL
ARG NEXT_PUBLIC_PUSHER_KEY
ARG NEXT_PUBLIC_PUSHER_CLUSTER
ARG NEXT_PUBLIC_PUSHER_URL

ENV NEXT_PUBLIC_APP_URL=$NEXT_PUBLIC_APP_URL
ENV NEXT_PUBLIC_PUSHER_KEY=$NEXT_PUBLIC_PUSHER_KEY
ENV NEXT_PUBLIC_PUSHER_CLUSTER=$NEXT_PUBLIC_PUSHER_CLUSTER
ENV NEXT_PUBLIC_PUSHER_URL=$NEXT_PUBLIC_PUSHER_URL

# Placeholders de build: evitam exigir segredos reais na imagem.
ENV MONGODB_URI="mongodb://localhost:27017/dummy"
ENV NEXT_TELEMETRY_DISABLED=1
# Heap do Node no build: o next build --webpack passou de ~3,4 GB e estourou o teto de 4 GB
# ("JavaScript heap out of memory", v0.130, v0.133 e v0.137). O builder tem 24 GiB.
ENV NEXT_CPU_COUNT=2
ENV NODE_OPTIONS=--max-old-space-size=8192

RUN pnpm run build

# Stage 4: Runner
FROM base AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1

RUN addgroup --system --gid 1001 nodejs
RUN adduser --system --uid 1001 nextjs

COPY --from=builder /app/public ./public

RUN mkdir .next
RUN chown nextjs:nodejs .next

COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
# Documentação do app lida pelas ferramentas de documentação do MCP do Zaturno (list_app_docs/read_app_doc/search_app_docs).
COPY --from=builder --chown=nextjs:nodejs /app/aicontext ./aicontext
COPY --from=builder /app/scripts/check-mongo-topology.mjs ./scripts/check-mongo-topology.mjs
# PDFs (ZC-60): as fontes do pdfkit vêm por createRequire, fora do rastreamento do Webpack; sem elas a imagem não sai.
COPY --from=builder /app/scripts/check-pdf-render.mjs ./scripts/check-pdf-render.mjs
RUN node scripts/check-pdf-render.mjs

USER nextjs

ENV HOSTNAME="0.0.0.0"

CMD ["sh", "-c", "node scripts/check-mongo-topology.mjs && exec node server.js"]
