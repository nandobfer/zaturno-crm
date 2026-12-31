import type { NextRequest } from "next/server"
import type { HttpMethod, IntegrationRoute } from "@nandobfer/integracoes/server"
import type { IntegrationId } from "@/lib/integrations/catalog"
import * as crmApiTokens from "../routes/crm_api/tokens/route"
import * as crmApiToken from "../routes/crm_api/tokens/[tokenId]/route"
import * as guidesCompanies from "../routes/guides/empresas/route"
import * as marketingPolicyImpact from "../routes/marketing/policy/impact/route"
import * as marketingPolicy from "../routes/marketing/policy/route"
import * as metaPricing from "../routes/meta/pricing/route"
import * as metaWebhook from "../routes/meta/webhook/route"
import * as plansProducts from "../routes/planos/products/route"
import * as plansSync from "../routes/planos/products/sync/route"

/**
 * Rotas próprias das integrações, servidas pela central no mesmo caminho de sempre (`/api/integrations/<id>/...`):
 * hooks, ferramentas MCP e o `FORBIDDEN_PATHS` continuam valendo. Cada handler é o de antes (`withAuthRoute`), com a
 * sessão, o aceite dos termos e a permissão conferidos por ele mesmo — por isso a rota é `public` para a central.
 * As rotas das integrações que vêm de módulos da biblioteca (Perfix, Tema, Termos, Pagamentos, Engramind, Planos,
 * Landing Page e Guias) são do módulo, nos mesmos caminhos; as daqui, nessas integrações, são acrescentadas ao módulo.
 */

type NextHandler = (req: NextRequest, context: { params: Promise<never> }) => Promise<Response>
type RouteModule = Partial<Record<HttpMethod, NextHandler>>

const METHODS: readonly HttpMethod[] = ["GET", "POST", "PUT", "PATCH", "DELETE"]

/** As rotas (um método por entrada) de um módulo de rota do Next. */
function routesOf(path: string, module: RouteModule): IntegrationRoute[] {
    return METHODS.flatMap((method) => {
        const handler = module[method]
        if (!handler) return []
        return [{ method, path, public: true, handler: ({ request, params }) => handler(request as NextRequest, { params: Promise.resolve(params) as Promise<never> }) }]
    })
}

const asModule = (module: object) => module as RouteModule

export const INTEGRATION_ROUTES: Partial<Record<IntegrationId, readonly IntegrationRoute[]>> = {
    crm_api: [...routesOf("crm_api/tokens", asModule(crmApiTokens)), ...routesOf("crm_api/tokens/:tokenId", asModule(crmApiToken))],
    // Rota do CRM acrescentada ao módulo `/guias` (empresas que o editor acessa, para abrir a prévia na tela real).
    guides: routesOf("guides/empresas", asModule(guidesCompanies)),
    marketing: [...routesOf("marketing/policy", asModule(marketingPolicy)), ...routesOf("marketing/policy/impact", asModule(marketingPolicyImpact))],
    meta: [...routesOf("meta/pricing", asModule(metaPricing)), ...routesOf("meta/webhook", asModule(metaWebhook))],
    // Rotas da cobrança acrescentadas ao módulo `/planos` (produtos no gateway).
    planos: [...routesOf("planos/products", asModule(plansProducts)), ...routesOf("planos/products/sync", asModule(plansSync))],
}
