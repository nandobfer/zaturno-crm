import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { saleTrialSettingsSchema } from "@/features/portfolios/schemas"
import { getSaleTrialSettings, saveSaleTrialSettings } from "@/features/portfolios/services/settings-service"

/**
 * GET/PUT /api/{slug}/settings/portfolio-sale-trial — Configurações › Carteira › Prazo para vender cliente
 * do Bolsão (issue #245). Mesmas permissões da Devolução ao Bolsão, que fica no mesmo bloco.
 */
export const GET = withCompanyRoute(async ({ ctx }) => ok(await getSaleTrialSettings(ctx.companyId)), { permission: "settings.portfolio.view" })

export const PUT = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, saleTrialSettingsSchema)
        if (!body.ok) return body.response
        return ok(await saveSaleTrialSettings(ctx, body.data))
    },
    { permission: "settings.portfolio.return" },
)
