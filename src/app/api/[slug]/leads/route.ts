import { created, ok, validationError } from "@/lib/api/responses"
import { queryToObject } from "@/lib/api/query"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { createLeadSchema, leadListQuerySchema } from "@/features/funnel/schemas"
import { createManualLead } from "@/features/funnel/services/lead-manual-service"
import { listFunnel } from "@/features/funnel/services/lead-query"

/** GET /api/{slug}/leads — cards por coluna no escopo, contagens, "Em cotação" e desfechos. */
export const GET = withCompanyRoute(
    async ({ req, ctx }) => {
        const parsed = leadListQuerySchema.safeParse(queryToObject(req.nextUrl.searchParams, ["filial", "campanha", "responsavel"]))
        if (!parsed.success) return validationError(parsed.error)
        return ok(await listFunnel(ctx, parsed.data))
    },
    { permission: "funnel.view" },
)

/**
 * POST /api/{slug}/leads — cria lead manualmente (cliente da base ou temporário) em Prospecção,
 * Lead ou Venda quente. 409 se o cliente/contato já está no funil.
 */
export const POST = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, createLeadSchema)
        if (!body.ok) return body.response
        return created(await createManualLead(ctx, body.data))
    },
    { permission: "funnel.create" },
)
