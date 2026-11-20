import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { customFieldUpdateSchema } from "@/features/custom-fields/schemas"
import { updateCustomField } from "@/features/custom-fields/services/custom-field-service"
import { CLIENT_FIELD_ENTITIES } from "@/features/custom-fields/constants"

export const runtime = "nodejs"

/** PATCH /api/{slug}/settings/custom-fields/{id} — edita, arquiva (`arquivado: true`) ou restaura o campo do cliente/contato. */
export const PATCH = withCompanyRoute<{ id: string }>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, customFieldUpdateSchema)
        if (!body.ok) return body.response
        return ok(await updateCustomField(ctx, params.id, body.data, CLIENT_FIELD_ENTITIES))
    },
    { permission: "settings.clientprofile.manage" },
)
