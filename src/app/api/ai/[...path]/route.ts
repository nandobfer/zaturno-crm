import { integrations } from "@/lib/integrations/runtime"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/**
 * Rotas da camada de IA do módulo `/ia` da biblioteca (ZC-75), no hub "Provedores de IA": chaves de API (chaveiro,
 * principal, em uso, plano de cobrança), modelos, consumo, créditos do Vercel AI Gateway, favoritos de modelo e
 * provedores customizados. As rotas próprias do CRM em `/api/ai/*` (agentes, assistente, memórias, custos,
 * Garimpeiro e a situação dos provedores) são estáticas e vêm antes deste catch-all. Sessão do usuário + permissão da
 * integração (`integrations.ai.*`); não é endpoint público por token.
 */
export const { GET, POST, PUT, PATCH, DELETE } = integrations.nextHandlers("ai")
