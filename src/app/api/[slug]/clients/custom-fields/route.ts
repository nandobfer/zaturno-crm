import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { CLIENT_FIELD_ENTITIES, type CustomFieldEntity } from "@/features/custom-fields/constants"
import { getVisibleCustomFields } from "@/features/custom-fields/services/custom-field-service"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/**
 * GET /api/{slug}/clients/custom-fields?entidade=clientes — campos personalizados ATIVOS da empresa,
 * na ordem, só os que a pessoa pode ver: a ficha e o formulário de cliente montam os campos a partir deles.
 */
export const GET = withCompanyRoute(
    async ({ req, ctx }) => {
        const requested = req.nextUrl.searchParams.get("entidade") ?? "clientes"
        const entidade: CustomFieldEntity = (CLIENT_FIELD_ENTITIES as readonly string[]).includes(requested) ? (requested as CustomFieldEntity) : "clientes"
        return ok(await getVisibleCustomFields(ctx, entidade))
    },
    { permission: "clients.view" },
)
