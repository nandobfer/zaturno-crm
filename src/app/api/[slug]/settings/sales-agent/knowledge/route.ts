import { created, ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { knowledgeCreateSchema } from "@/features/sales-agent/knowledge/schemas"
import { createKnowledgeDocument, listKnowledgeDocuments } from "@/features/sales-agent/knowledge/document-service"

export const runtime = "nodejs"
/** A leitura começa depois da resposta (`after()`) e usa o tempo desta função; o restante continua no agendador. */
export const maxDuration = 300

/** GET /api/{slug}/settings/sales-agent/knowledge — documentos da base de conhecimento do Agente Vendedor. */
export const GET = withCompanyRoute(async ({ ctx }) => ok(await listKnowledgeDocuments(ctx)), { permission: "sales_agent.configure" })

/** POST /api/{slug}/settings/sales-agent/knowledge — confirma o envio (arquivo já no storage) e cria o documento. */
export const POST = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, knowledgeCreateSchema)
        if (!body.ok) return body.response
        return created(await createKnowledgeDocument(ctx, body.data))
    },
    { permission: "sales_agent.configure" },
)
