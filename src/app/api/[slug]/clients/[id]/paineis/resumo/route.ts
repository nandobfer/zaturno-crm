import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { getClientPurchaseSummary } from "@/features/data-sources/panels/service"

/** GET /api/{slug}/clients/{id}/paineis/resumo — total, notas, última compra e itens mais comprados (12 meses). */
export const GET = withCompanyRoute<{ id: string }>(async ({ ctx, params }) => ok(await getClientPurchaseSummary(ctx, params.id)), {
    permission: "clients.purchases.view",
})
