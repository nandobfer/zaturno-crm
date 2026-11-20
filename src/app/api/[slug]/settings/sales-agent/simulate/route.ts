import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { ok } from "@/lib/api/responses"
import { simulateSchema, simulateTurn } from "@/features/sales-agent/services/simulator-service"

export const maxDuration = 120

/** POST /api/{slug}/settings/sales-agent/simulate — uma resposta do Simulador (nada é gravado nem enviado). */
export const POST = withCompanyRoute(async ({ req, ctx }) => {
    const body = await parseBody(req, simulateSchema)
    if (!body.ok) return body.response
    return ok(await simulateTurn(ctx, body.data))
}, { permission: "sales_agent.configure" })
