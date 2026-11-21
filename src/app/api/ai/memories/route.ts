import { parseBody } from "@/lib/auth/company-route"
import { withAuthRoute } from "@/lib/auth/route"
import { created, ok } from "@/lib/api/responses"
import { memoryInputSchema } from "@/features/ai/schemas"
import { createAgentMemory, listAgentMemories } from "@/features/ai/server/agent-memory-service"

const GLOBAL = { escopo: "global", companyId: null } as const

/** GET /api/ai/memories — memórias globais do Agente Vendedor (todas as empresas). */
export const GET = withAuthRoute(async () => ok(await listAgentMemories(GLOBAL)), { permission: "integrations.ai.view" })

/** POST /api/ai/memories — cria no canal global do Engramind (o título vem do Redator). */
export const POST = withAuthRoute(
    async ({ req, auth }) => {
        const body = await parseBody(req, memoryInputSchema)
        if (!body.ok) return body.response
        return created(await createAgentMemory(GLOBAL, body.data.texto, auth))
    },
    { permission: "integrations.ai.edit" },
)
