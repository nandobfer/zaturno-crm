import { created, ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { customFieldInputSchema } from "@/features/custom-fields/schemas"
import { createCustomField, getCustomFieldSettings } from "@/features/custom-fields/services/custom-field-service"
import { CLIENT_FIELD_ENTITIES } from "@/features/custom-fields/constants"
import { DomainError } from "@/lib/auth/company-route"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/{slug}/settings/custom-fields — campos do cliente (com os arquivados) e a fonte dona dos clientes. */
export const GET = withCompanyRoute(async ({ ctx }) => ok(await getCustomFieldSettings(ctx)), { permission: "settings.clientprofile.view" })

/** POST /api/{slug}/settings/custom-fields — cria um campo (chave gerada do rótulo quando não vem). */
export const POST = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, customFieldInputSchema)
        if (!body.ok) return body.response
        // Campo do produto é de Configurações › Produtos (outra permissão).
        if (!CLIENT_FIELD_ENTITIES.includes(body.data.entidade)) throw new DomainError(422, "Campos do produto são criados em Configurações › Produtos", "WRONG_ENTITY")
        return created(await createCustomField(ctx, body.data))
    },
    { permission: "settings.clientprofile.manage" },
)
