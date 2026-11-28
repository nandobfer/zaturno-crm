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
import * as paymentsEvents from "../routes/pagamentos/events/route"
import * as paymentsReprocess from "../routes/pagamentos/events/[id]/reprocess/route"
import * as paymentsStatus from "../routes/pagamentos/status/route"
import * as paymentsWebhook from "../routes/pagamentos/webhook-register/route"
import * as perfixSettings from "../routes/perfix/settings/route"
import * as plansProducts from "../routes/planos/products/route"
import * as plansSync from "../routes/planos/products/sync/route"
import * as plansSettings from "../routes/planos/settings/route"
import * as themeAssets from "../routes/tema/assets/[asset]/route"
import * as themeSettings from "../routes/tema/settings/route"
import * as termsVersions from "../routes/termos/versions/route"

/**
 * Rotas próprias das integrações, servidas pela central no mesmo caminho de sempre (`/api/integrations/<id>/...`):
 * hooks, ferramentas MCP e o `FORBIDDEN_PATHS` continuam valendo. Cada handler é o de antes (`withAuthRoute`), com a
 * sessão, o aceite dos termos e a permissão conferidos por ele mesmo — por isso a rota é `public` para a central.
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

const okJson = (data: unknown) => Response.json({ success: true, data })

/** Empresas que a pessoa alcança (`all`: todas; vinculada: só as dela). */
async function reachableCompanyIds(): Promise<Set<string> | "all"> {
    const { getAuthContext } = await import("@/lib/auth/server")
    const auth = await getAuthContext()
    return auth.companyAccess === "all" ? "all" : new Set(auth.companyIds)
}

/** Aba "Memórias" do Engramind (ZC-71): proxy só leitura da rede do app e os rótulos legíveis dos canais. */
const ENGRAMIND_ROUTES: readonly IntegrationRoute[] = [
    ...(["GET", "POST", "PUT", "PATCH", "DELETE"] as const).map(
        (method): IntegrationRoute => ({
            method,
            path: "engramind/universo/*",
            // Leitura para a central (ver a integração); escrita é recusada pelo próprio proxy (ENGRAMIND_READ_ONLY).
            action: "view",
            handler: async ({ request }) => {
                const [{ getAuthContext }, { handleAppUniverseProxy }] = await Promise.all([import("@/lib/auth/server"), import("@/features/engramind/server/app-universe")])
                return handleAppUniverseProxy(request, await getAuthContext())
            },
        }),
    ),
    {
        method: "GET",
        path: "engramind/universo-rotulos",
        handler: async () => {
            const [{ getAuthContext }, { appUniverseLabels, canReadAppUniverse }, { MEMORIES_FORBIDDEN_MESSAGE }] = await Promise.all([
                import("@/lib/auth/server"),
                import("@/features/engramind/server/app-universe"),
                import("@/features/engramind/display/app-universe"),
            ])
            if (!canReadAppUniverse(await getAuthContext())) return Response.json({ success: false, error: MEMORIES_FORBIDDEN_MESSAGE, code: "ENGRAMIND_MEMORIES_FORBIDDEN" }, { status: 403 })
            return okJson(await appUniverseLabels())
        },
    },
]

/** Rotas de leitura da integração Perfix (a central confere `integrations.perfix.view`). */
const PERFIX_ROUTES: readonly IntegrationRoute[] = [
    {
        method: "GET",
        path: "perfix/visao-geral",
        handler: async () => {
            const { getPerfixOverview } = await import("@/features/perfix/server/status")
            const [overview, reachable] = await Promise.all([getPerfixOverview(), reachableCompanyIds()])
            return okJson({ ...overview, empresas: reachable === "all" ? overview.empresas : overview.empresas.filter((item) => reachable.has(item.id)) })
        },
    },
    {
        method: "GET",
        path: "perfix/versao",
        handler: async () => okJson(await (await import("@/features/perfix/server/version-check")).getPerfixVersion()),
    },
    {
        method: "GET",
        path: "perfix/empresas/:companyId/perfis",
        handler: async ({ params }) => {
            const reachable = await reachableCompanyIds()
            // Empresa fora do alcance é a mesma 404 da inexistente.
            if (reachable !== "all" && !reachable.has(params.companyId!)) return Response.json({ success: false, error: "Não encontrado", code: "NOT_FOUND" }, { status: 404 })
            return okJson(await (await import("@/features/perfix/server/status")).listCompanyRolesOverview(params.companyId!))
        },
    },
]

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
    pagamentos: [
        ...routesOf("pagamentos/events", asModule(paymentsEvents)),
        ...routesOf("pagamentos/events/:id/reprocess", asModule(paymentsReprocess)),
        ...routesOf("pagamentos/status", asModule(paymentsStatus)),
        ...routesOf("pagamentos/webhook-register", asModule(paymentsWebhook)),
    ],
    perfix: [...routesOf("perfix/settings", asModule(perfixSettings)), ...PERFIX_ROUTES],
    engramind: ENGRAMIND_ROUTES,
    planos: [...routesOf("planos/products", asModule(plansProducts)), ...routesOf("planos/products/sync", asModule(plansSync)), ...routesOf("planos/settings", asModule(plansSettings))],
    tema: [...routesOf("tema/settings", asModule(themeSettings)), ...routesOf("tema/assets/:asset", asModule(themeAssets))],
    termos: routesOf("termos/versions", asModule(termsVersions)),
}
