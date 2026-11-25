import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { getCostBanner } from "@/features/whatsapp/costs/banner-service"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/{slug}/whatsapp/cost-banner — faixa de custo do WhatsApp no topo (ZC-45); `nivel: null` = sem faixa. */
export const GET = withCompanyRoute(async ({ ctx }) => ok(await getCostBanner(ctx)), { permission: "settings.whatsapp.costs.view" })
