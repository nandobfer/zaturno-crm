import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { created, ok } from "@/lib/api/responses"
import { memoryInputSchema } from "@/features/ai/schemas"
import { createAgentMemory, listAgentMemories } from "@/features/ai/server/agent-memory-service"
import { assertCanConfigure } from "@/features/sales-agent/services/settings-service"

/** GET /api/{slug}/settings/sales-agent/memories — memórias da empresa do Agente Vendedor. */
export const GET = withCompanyRoute(async ({ ctx }) => {
    await assertCanConfigure(ctx)
    return ok(await listAgentMemories({ escopo: "empresa", companyId: ctx.companyId }))
}, { permission: "sales_agent.configure" })

/** POST /api/{slug}/settings/sales-agent/memories — cria no canal da empresa no Engramind (o título vem do Redator). */
export const POST = withCompanyRoute(async ({ req, ctx }) => {
    await assertCanConfigure(ctx)
    const body = await parseBody(req, memoryInputSchema)
    if (!body.ok) return body.response
    return created(await createAgentMemory({ escopo: "empresa", companyId: ctx.companyId }, body.data.texto, ctx.auth))
}, { permission: "sales_agent.configure" })
