import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { purchaseProfileSchema } from "@/features/clients/schemas"
import { getPurchaseProfileSettings, updatePurchaseProfile } from "@/features/clients/services/purchase-profile-service"

export const runtime = "nodejs"

/** GET /api/{slug}/settings/purchase-profile — tags de perfil de compra da empresa (e o padrão). */
export const GET = withCompanyRoute(async ({ ctx }) => ok(await getPurchaseProfileSettings(ctx)), { permission: "settings.clientprofile.view" })

/** PUT /api/{slug}/settings/purchase-profile — `{ compraFrequente, esfriando, novoCliente, toleranciaPct }`. */
export const PUT = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, purchaseProfileSchema)
        if (!body.ok) return body.response
        return ok(await updatePurchaseProfile(ctx, body.data))
    },
    { permission: "settings.clientprofile.manage" },
)
