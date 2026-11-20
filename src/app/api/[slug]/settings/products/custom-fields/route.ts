import { created, ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { customFieldInputSchema } from "@/features/custom-fields/schemas"
import { createCustomField, getCustomFieldSettings } from "@/features/custom-fields/services/custom-field-service"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/{slug}/settings/products/custom-fields — campos do produto (com os arquivados). */
export const GET = withCompanyRoute(async ({ ctx }) => ok(await getCustomFieldSettings(ctx, "produtos")), { permission: "settings.products.view" })

/** POST /api/{slug}/settings/products/custom-fields — cria um campo do produto (a entidade vem da rota). */
export const POST = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, customFieldInputSchema)
        if (!body.ok) return body.response
        return created(await createCustomField(ctx, { ...body.data, entidade: "produtos", preenchidoPor: "usuarios", colunaFonte: null }))
    },
    { permission: "settings.products.manage" },
)
