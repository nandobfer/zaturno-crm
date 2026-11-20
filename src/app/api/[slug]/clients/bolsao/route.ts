import { ok, validationError } from "@/lib/api/responses"
import { queryToObject } from "@/lib/api/query"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { clientBolsaoQuerySchema } from "@/features/clients/schemas"
import { listClientBolsao } from "@/features/clients/services/client-bolsao-service"

/**
 * GET /api/{slug}/clients/bolsao — clientes sem dono das filiais do usuário (Bolsão de clientes,
 * issue #50). Exige `clients.view` e "Ver o Bolsão" (`conversations.bolsao`; sem ela, 403).
 */
export const GET = withCompanyRoute(
    async ({ req, ctx }) => {
        const parsed = clientBolsaoQuerySchema.safeParse(queryToObject(req.nextUrl.searchParams, ["cidade", "motivo", "filial"]))
        if (!parsed.success) return validationError(parsed.error)
        return ok(await listClientBolsao(ctx, parsed.data))
    },
    { permission: "clients.view" },
)
