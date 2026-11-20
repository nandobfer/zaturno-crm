import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { knowledgeUpdateSchema } from "@/features/sales-agent/knowledge/schemas"
import { deleteKnowledgeDocument, updateKnowledgeDocument } from "@/features/sales-agent/knowledge/document-service"

export const runtime = "nodejs"
export const maxDuration = 300

/** PATCH /api/{slug}/settings/sales-agent/knowledge/{id} — ativar/inativar ou trocar o arquivo (lê de novo). */
export const PATCH = withCompanyRoute<{ id: string }>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, knowledgeUpdateSchema)
        if (!body.ok) return body.response
        return ok(await updateKnowledgeDocument(ctx, params.id, body.data))
    },
    { permission: "sales_agent.configure" },
)

/** DELETE /api/{slug}/settings/sales-agent/knowledge/{id} — exclui o documento (fichas, famílias e atributos aceitos ficam). */
export const DELETE = withCompanyRoute<{ id: string }>(
    async ({ ctx, params }) => {
        await deleteKnowledgeDocument(ctx, params.id)
        return ok({ id: params.id })
    },
    { permission: "sales_agent.configure" },
)
