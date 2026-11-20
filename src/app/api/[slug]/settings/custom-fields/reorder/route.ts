import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { customFieldReorderSchema } from "@/features/custom-fields/schemas"
import { reorderCustomFields } from "@/features/custom-fields/services/custom-field-service"
import { CLIENT_FIELD_ENTITIES } from "@/features/custom-fields/constants"
import { DomainError } from "@/lib/auth/company-route"

export const runtime = "nodejs"

/** PUT /api/{slug}/settings/custom-fields/reorder — nova ordem dos campos ativos (`{ entidade, ids }`). */
export const PUT = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, customFieldReorderSchema)
        if (!body.ok) return body.response
        if (!CLIENT_FIELD_ENTITIES.includes(body.data.entidade)) throw new DomainError(422, "Campos do produto são ordenados em Configurações › Produtos", "WRONG_ENTITY")
        return ok(await reorderCustomFields(ctx, body.data.entidade, body.data.ids))
    },
    { permission: "settings.clientprofile.manage" },
)
