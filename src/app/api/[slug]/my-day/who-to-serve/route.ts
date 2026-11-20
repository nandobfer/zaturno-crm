import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { listWhoToServe } from "@/features/my-day/services/who-to-serve-service"

/** GET /api/{slug}/my-day/who-to-serve — "Quem atender hoje" do Meu dia (issue #90; exige também a Minha carteira). */
export const GET = withCompanyRoute(async ({ ctx }) => ok(await listWhoToServe(ctx)), { permission: "my_day.view" })
