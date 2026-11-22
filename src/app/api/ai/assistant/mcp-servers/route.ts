import { created, ok } from "@/lib/api/responses"
import { parseBody } from "@/lib/auth/company-route"
import { withAuthRoute } from "@/lib/auth/route"
import { assistantMcpServerInputSchema } from "@/features/assistant/mcp"
import { listMcpServers, saveMcpServer } from "@/features/assistant/server/mcp"

/** GET /api/ai/assistant/mcp-servers — servidores MCP externos do assistente (cabeçalhos sem valor). */
export const GET = withAuthRoute(async () => ok(await listMcpServers()), { permission: "integrations.ai.view" })

/** POST — cadastra (só https público; perfis que usam; padrão nenhum). */
export const POST = withAuthRoute(
    async ({ req, auth }) => {
        const body = await parseBody(req, assistantMcpServerInputSchema)
        if (!body.ok) return body.response
        return created(await saveMcpServer(null, body.data, auth))
    },
    { permission: "integrations.ai.edit" },
)
