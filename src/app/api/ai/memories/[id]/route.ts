import { parseBody } from "@/lib/auth/company-route"
import { withAuthRoute } from "@/lib/auth/route"
import { ok } from "@/lib/api/responses"
import { memoryInputSchema } from "@/features/ai/schemas"
import { deleteAgentMemory, updateAgentMemory } from "@/features/ai/server/agent-memory-service"

const GLOBAL = { escopo: "global", companyId: null } as const

/** PATCH /api/ai/memories/{id} — edita no Engramind (o Redator refaz o título). */
export const PATCH = withAuthRoute<{ id: string }>(
    async ({ req, auth, params }) => {
        const body = await parseBody(req, memoryInputSchema)
        if (!body.ok) return body.response
        return ok(await updateAgentMemory(GLOBAL, params.id, body.data.texto, auth))
    },
    { permission: "integrations.ai.edit" },
)

/** DELETE /api/ai/memories/{id} — exclui (a auditoria guarda o texto). */
export const DELETE = withAuthRoute<{ id: string }>(
    async ({ auth, params }) => {
        await deleteAgentMemory(GLOBAL, params.id, auth)
        return ok({ id: params.id })
    },
    { permission: "integrations.ai.edit" },
)
