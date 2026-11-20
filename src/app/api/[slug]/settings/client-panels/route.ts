import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { clientPanelsSchema } from "@/features/data-sources/panels/config"
import { updateClientPanels } from "@/features/custom-fields/services/custom-field-service"

export const runtime = "nodejs"

/** PUT /api/{slug}/settings/client-panels — painéis da ficha ligados/desligados e na ordem (`{ paineis: [{ painel, ativo }] }`). */
export const PUT = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, clientPanelsSchema)
        if (!body.ok) return body.response
        return ok(await updateClientPanels(ctx, body.data.paineis))
    },
    { permission: "settings.clientprofile.manage" },
)
