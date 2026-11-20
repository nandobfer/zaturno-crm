import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { getClientPurchases } from "@/features/data-sources/panels/service"

/** GET /api/{slug}/clients/{id}/paineis/compras?offset= — itens e serviços comprados (fonte dos clientes, na hora). */
export const GET = withCompanyRoute<{ id: string }>(
    async ({ req, ctx, params }) => {
        const offset = Math.max(0, Number(req.nextUrl.searchParams.get("offset")) || 0)
        return ok(await getClientPurchases(ctx, params.id, offset))
    },
    { permission: "clients.purchases.view" },
)
