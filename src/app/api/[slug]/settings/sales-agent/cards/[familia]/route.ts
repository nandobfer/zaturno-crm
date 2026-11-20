import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { ok } from "@/lib/api/responses"
import { cardInputSchema } from "@/features/sales-agent/schemas"
import { deleteKnowledgeCard, saveKnowledgeCard } from "@/features/sales-agent/services/cards-service"

/** PUT /api/{slug}/settings/sales-agent/cards/{familia} — cria ou edita a ficha da família. */
export const PUT = withCompanyRoute<{ familia: string }>(async ({ req, ctx, params }) => {
    const body = await parseBody(req, cardInputSchema)
    if (!body.ok) return body.response
    return ok(await saveKnowledgeCard(ctx, decodeURIComponent(params.familia), body.data))
}, { permission: "sales_agent.configure" })

/** DELETE /api/{slug}/settings/sales-agent/cards/{familia} — exclui a ficha (a família volta a "Sem ficha"). */
export const DELETE = withCompanyRoute<{ familia: string }>(async ({ ctx, params }) => ok(await deleteKnowledgeCard(ctx, decodeURIComponent(params.familia))), { permission: "sales_agent.configure" })
