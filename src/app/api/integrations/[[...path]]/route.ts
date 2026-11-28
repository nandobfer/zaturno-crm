import { integrations } from "@/lib/integrations/runtime"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/**
 * Rotas da central de integrações (`/api/integrations/...`), despachadas pelo registro: lista, detalhe, PATCH, teste,
 * logs, explorador, rotinas, revelar campo privado e as rotas próprias das integrações (Guias, Planos, Tema, Termos,
 * Landing, Meta, Pagamentos, Perfix e tokens da API do CRM). Sessão do usuário; não é endpoint público por token.
 */
export const { GET, POST, PUT, PATCH, DELETE } = integrations.nextHandlers("integrations")
