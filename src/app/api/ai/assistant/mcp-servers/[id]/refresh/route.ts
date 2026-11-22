import { ok } from "@/lib/api/responses"
import { withAuthRoute } from "@/lib/auth/route"
import { refreshMcpServer } from "@/features/assistant/server/mcp"

export const runtime = "nodejs"

/** POST /api/ai/assistant/mcp-servers/{id}/refresh — testa a conexão e atualiza a lista de ferramentas. */
export const POST = withAuthRoute<{ id: string }>(async ({ params }) => ok(await refreshMcpServer(params.id)), { permission: "integrations.ai.edit" })
