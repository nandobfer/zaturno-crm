import { ok } from "@/lib/api/responses"
import { parseBody } from "@/lib/auth/company-route"
import { withAuthRoute } from "@/lib/auth/route"
import { assistantMcpServerInputSchema } from "@/features/assistant/mcp"
import { deleteMcpServer, saveMcpServer } from "@/features/assistant/server/mcp"

/** PUT /api/ai/assistant/mcp-servers/{id} — edita (cabeçalho com valor `null` mantém o salvo). */
export const PUT = withAuthRoute<{ id: string }>(
    async ({ req, auth, params }) => {
        const body = await parseBody(req, assistantMcpServerInputSchema)
        if (!body.ok) return body.response
        return ok(await saveMcpServer(params.id, body.data, auth))
    },
    { permission: "integrations.ai.edit" },
)

export const DELETE = withAuthRoute<{ id: string }>(
    async ({ auth, params }) => {
        await deleteMcpServer(params.id, auth)
        return ok({ id: params.id })
    },
    { permission: "integrations.ai.edit" },
)
