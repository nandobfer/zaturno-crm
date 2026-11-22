import { ok } from "@/lib/api/responses"
import { withAuthRoute } from "@/lib/auth/route"
import { assistantToolMetas } from "@/features/assistant/server/tool-catalog"

/** GET /api/ai/assistant/tools — catálogo do assistente (as ferramentas do MCP + memórias e skills), para a aba Ferramentas. */
export const GET = withAuthRoute(async () => ok(assistantToolMetas()), { permission: "integrations.ai.view" })
