import { created, ok } from "@/lib/api/responses"
import { parseBody } from "@/lib/auth/company-route"
import { withAuthRoute } from "@/lib/auth/route"
import { memoryInputSchema } from "@/features/ai/schemas"
import { createAssistantMemory, listAssistantMemories } from "@/features/assistant/server/memory"
import { memoryScopeOf } from "@/features/assistant/server/memory-scope"

/** GET /api/ai/assistant/memories?escopo=global|empresa|usuario — memórias do Agente Assistente no Engramind. */
export const GET = withAuthRoute(async ({ req }) => ok(await listAssistantMemories(await memoryScopeOf(req.nextUrl.searchParams))), { permission: "integrations.ai.view" })

/** POST — cria no canal do escopo (o resumo vem do Redator do Engramind). Engramind fora do ar → 503. */
export const POST = withAuthRoute(
    async ({ req, auth }) => {
        const scope = await memoryScopeOf(req.nextUrl.searchParams)
        const body = await parseBody(req, memoryInputSchema)
        if (!body.ok) return body.response
        return created(await createAssistantMemory(scope, body.data.texto, auth))
    },
    { permission: "integrations.ai.edit" },
)
