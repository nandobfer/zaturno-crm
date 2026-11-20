import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { getClientFleet } from "@/features/data-sources/panels/service"

/** GET /api/{slug}/clients/{id}/paineis/frota — veículos do cliente por modelo (fonte dos clientes, na hora). */
export const GET = withCompanyRoute<{ id: string }>(async ({ ctx, params }) => ok(await getClientFleet(ctx, params.id)), {
    permission: "clients.view",
})
