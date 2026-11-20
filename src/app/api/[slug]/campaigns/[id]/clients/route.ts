import { ok, validationError } from "@/lib/api/responses"
import { queryToObject } from "@/lib/api/query"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { campaignScopeFiltersSchema } from "@/features/dashboard/schemas"
import { listCampaignClients } from "@/features/campaigns/services/campaign-clients-service"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/**
 * GET /api/{slug}/campaigns/{id}/clients — clientes da campanha no escopo do usuário, com contato,
 * etapa, valor convertido e volumes; `regional`, `filial`, `vendedor` (listas por vírgula).
 */
export const GET = withCompanyRoute<{ id: string }>(
    async ({ req, ctx, params }) => {
        const parsed = campaignScopeFiltersSchema.safeParse(queryToObject(req.nextUrl.searchParams, ["regional", "filial", "vendedor"]))
        if (!parsed.success) return validationError(parsed.error)
        return ok(await listCampaignClients(ctx, params.id, parsed.data))
    },
    { permission: "campaigns.clients" },
)
