import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { getClientCredit } from "@/features/data-sources/panels/service"

/** GET /api/{slug}/clients/{id}/paineis/credito — limite, validade e títulos em aberto (fonte dos clientes, na hora). */
export const GET = withCompanyRoute<{ id: string }>(async ({ ctx, params }) => ok(await getClientCredit(ctx, params.id)), {
    permission: "clients.credit.view",
})
