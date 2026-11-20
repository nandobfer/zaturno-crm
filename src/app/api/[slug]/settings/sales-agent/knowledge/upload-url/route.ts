import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { knowledgeUploadUrlSchema } from "@/features/sales-agent/knowledge/schemas"
import { createKnowledgeUploadUrl } from "@/features/sales-agent/knowledge/document-service"

export const runtime = "nodejs"

/** POST /api/{slug}/settings/sales-agent/knowledge/upload-url — URL assinada para o navegador enviar o documento direto ao storage. */
export const POST = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, knowledgeUploadUrlSchema)
        if (!body.ok) return body.response
        return ok(await createKnowledgeUploadUrl(ctx, body.data))
    },
    { permission: "sales_agent.configure" },
)
