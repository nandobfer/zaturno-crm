import { ok } from "@/lib/api/responses"
import { parseBody } from "@/lib/auth/company-route"
import { withAuthRoute } from "@/lib/auth/route"
import { memoryInputSchema } from "@/features/ai/schemas"
import { deleteAssistantMemory, updateAssistantMemory } from "@/features/assistant/server/memory"
import { memoryScopeOf } from "@/features/assistant/server/memory-scope"

/** PATCH /api/ai/assistant/memories/{id}?escopo=… — edita (a memória precisa estar no canal do escopo). */
export const PATCH = withAuthRoute<{ id: string }>(
    async ({ req, auth, params }) => {
        const scope = await memoryScopeOf(req.nextUrl.searchParams)
        const body = await parseBody(req, memoryInputSchema)
        if (!body.ok) return body.response
        return ok(await updateAssistantMemory(scope, params.id, body.data.texto, auth))
    },
    { permission: "integrations.ai.edit" },
)

/** DELETE — exclui (a auditoria guarda o texto). */
export const DELETE = withAuthRoute<{ id: string }>(
    async ({ req, auth, params }) => {
        await deleteAssistantMemory(await memoryScopeOf(req.nextUrl.searchParams), params.id, auth)
        return ok({ id: params.id })
    },
    { permission: "integrations.ai.edit" },
)
