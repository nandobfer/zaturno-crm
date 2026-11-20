import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { purchaseWindowUpdateSchema } from "@/features/clients/schemas"
import { getPurchaseStatusSettings, updatePurchaseWindow } from "@/features/clients/services/purchase-status-service"

export const runtime = "nodejs"

/** GET /api/{slug}/settings/purchase-status — regra da situação de compra da empresa e de cada filial ativa. */
export const GET = withCompanyRoute(async ({ ctx }) => ok(await getPurchaseStatusSettings(ctx)), { permission: "settings.clientprofile.view" })

/** PUT /api/{slug}/settings/purchase-status — `{ filialId: null | id, regra: null | { ativoMeses, inativoMeses } }`. */
export const PUT = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, purchaseWindowUpdateSchema)
        if (!body.ok) return body.response
        return ok(await updatePurchaseWindow(ctx, body.data))
    },
    { permission: "settings.clientprofile.manage" },
)
