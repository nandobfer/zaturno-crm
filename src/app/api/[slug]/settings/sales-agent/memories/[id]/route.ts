import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { ok } from "@/lib/api/responses"
import { memoryInputSchema } from "@/features/ai/schemas"
import { deleteAgentMemory, updateAgentMemory } from "@/features/ai/server/agent-memory-service"
import { assertCanConfigure } from "@/features/sales-agent/services/settings-service"

/** PATCH /api/{slug}/settings/sales-agent/memories/{id} — edita a memória da empresa. */
export const PATCH = withCompanyRoute<{ id: string }>(async ({ req, ctx, params }) => {
    await assertCanConfigure(ctx)
    const body = await parseBody(req, memoryInputSchema)
    if (!body.ok) return body.response
    return ok(await updateAgentMemory({ escopo: "empresa", companyId: ctx.companyId }, params.id, body.data.texto, ctx.auth))
}, { permission: "sales_agent.configure" })

/** DELETE /api/{slug}/settings/sales-agent/memories/{id} — exclui a memória da empresa. */
export const DELETE = withCompanyRoute<{ id: string }>(async ({ ctx, params }) => {
    await assertCanConfigure(ctx)
    await deleteAgentMemory({ escopo: "empresa", companyId: ctx.companyId }, params.id, ctx.auth)
    return ok({ id: params.id })
}, { permission: "sales_agent.configure" })
