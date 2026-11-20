import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { transferSchema } from "@/features/portfolios/schemas"
import { transferClients } from "@/features/portfolios/services/portfolio-transfer-service"

/**
 * POST /api/{slug}/portfolios/transfer — um bloco da transferência em lote (issue #88): os clientes, as
 * conversas e os leads em andamento passam ao vendedor. Responde `{ transferidos, conversas, ignorados }`.
 */
export const POST = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, transferSchema)
        if (!body.ok) return body.response
        return ok(await transferClients(ctx, body.data))
    },
    { permission: "portfolios.transfer" },
)
