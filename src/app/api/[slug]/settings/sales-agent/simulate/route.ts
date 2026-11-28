import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { ok } from "@/lib/api/responses"
import { simulateSchema, simulateTurn } from "@/features/sales-agent/services/simulator-service"

export const maxDuration = 120

/**
 * POST /api/{slug}/settings/sales-agent/simulate — uma resposta do Simulador. Nada é enviado; a única gravação é o
 * log técnico do turno (ZC-70), feito depois da resposta.
 */
export const POST = withCompanyRoute(async ({ req, ctx }) => {
    const body = await parseBody(req, simulateSchema)
    if (!body.ok) return body.response
    return ok(await simulateTurn(ctx, body.data))
}, { permission: "sales_agent.configure" })
