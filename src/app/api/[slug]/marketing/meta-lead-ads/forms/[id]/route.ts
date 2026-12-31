import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { metaFormConfigureSchema } from "@/features/marketing/meta-lead-ads/schemas"
import { configureForm, getForm } from "@/features/marketing/meta-lead-ads/services/form-service"

/** GET — perguntas, configuração e opções do formulário. */
export const GET = withCompanyRoute<{ slug: string; id: string }>(async ({ ctx, params }) => ok(await getForm(ctx, params.id)))

/** PUT — destino, mapeamento e autorizações (versão nova). */
export const PUT = withCompanyRoute<{ slug: string; id: string }>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, metaFormConfigureSchema)
        if (!body.ok) return body.response
        return ok(await configureForm(ctx, params.id, body.data))
    },
    { permission: "marketing.configure" },
)
