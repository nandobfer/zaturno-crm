import type { NextRequest } from "next/server"
import type { HttpMethod, IntegrationRoute } from "@nandobfer/integracoes/server"
import type { IntegrationId } from "@/lib/integrations/catalog"
import * as crmApiTokens from "../routes/crm_api/tokens/route"
import * as crmApiToken from "../routes/crm_api/tokens/[tokenId]/route"
import * as guidesElements from "../routes/guides/elementos/route"
import * as guidesCompanies from "../routes/guides/empresas/route"
import * as guidesList from "../routes/guides/guias/route"
import * as guideOne from "../routes/guides/guias/[id]/route"
import * as guideDraft from "../routes/guides/guias/[id]/rascunho/route"
import * as guideVersions from "../routes/guides/guias/[id]/versoes/route"
import * as guideVersion from "../routes/guides/guias/[id]/versoes/[versao]/route"
import * as guideActivate from "../routes/guides/guias/[id]/versoes/[versao]/ativar/route"
import * as guidesRoutes from "../routes/guides/rotas/route"
import * as landingVersions from "../routes/landing/versions/route"
import * as metaPricing from "../routes/meta/pricing/route"
import * as metaWebhook from "../routes/meta/webhook/route"
import * as plansProducts from "../routes/planos/products/route"
import * as plansSync from "../routes/planos/products/sync/route"
import * as plansSettings from "../routes/planos/settings/route"

/**
 * Rotas próprias das integrações, servidas pela central no mesmo caminho de sempre (`/api/integrations/<id>/...`):
 * hooks, ferramentas MCP e o `FORBIDDEN_PATHS` continuam valendo. Cada handler é o de antes (`withAuthRoute`), com a
 * sessão, o aceite dos termos e a permissão conferidos por ele mesmo — por isso a rota é `public` para a central.
 * As rotas das integrações que vêm de módulos da biblioteca (Perfix, Tema, Termos, Pagamentos, Engramind) são do
 * módulo, nos mesmos caminhos.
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
    guides: [
        ...routesOf("guides/elementos", asModule(guidesElements)),
        ...routesOf("guides/empresas", asModule(guidesCompanies)),
        ...routesOf("guides/rotas", asModule(guidesRoutes)),
        ...routesOf("guides/guias", asModule(guidesList)),
        ...routesOf("guides/guias/:id", asModule(guideOne)),
        ...routesOf("guides/guias/:id/rascunho", asModule(guideDraft)),
        ...routesOf("guides/guias/:id/versoes", asModule(guideVersions)),
        ...routesOf("guides/guias/:id/versoes/:versao", asModule(guideVersion)),
        ...routesOf("guides/guias/:id/versoes/:versao/ativar", asModule(guideActivate)),
    ],
    landing: routesOf("landing/versions", asModule(landingVersions)),
    meta: [...routesOf("meta/pricing", asModule(metaPricing)), ...routesOf("meta/webhook", asModule(metaWebhook))],
    planos: [...routesOf("planos/products", asModule(plansProducts)), ...routesOf("planos/products/sync", asModule(plansSync)), ...routesOf("planos/settings", asModule(plansSettings))],
}
