import { notFoundResponse, ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { dataEntitySchema, entitySourceInputSchema } from "@/features/data-sources/schemas"
import { setEntitySource } from "@/features/data-sources/services/data-source-settings"

export const runtime = "nodejs"

/** PUT /api/{slug}/settings/data-sources/{entidade} — troca a fonte dona (`{ fonte: "manual" | "api" | "planilha" }`). */
export const PUT = withCompanyRoute<{ entidade: string }>(
    async ({ req, ctx, params }) => {
        const entidade = dataEntitySchema.safeParse(params.entidade)
        if (!entidade.success) return notFoundResponse()
        const body = await parseBody(req, entitySourceInputSchema)
        if (!body.ok) return body.response
        return ok(await setEntitySource(ctx, entidade.data, body.data.fonte))
    },
    { permission: "settings.datasources.manage" },
)
