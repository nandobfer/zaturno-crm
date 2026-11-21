import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { refreshCompanyNumber } from "@/features/whatsapp/numbers/number-service"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** POST /api/{slug}/settings/whatsapp/number/refresh — relê da Meta o número de exibição, a situação e o limite. */
export const POST = withCompanyRoute(async ({ ctx }) => ok({ number: await refreshCompanyNumber(ctx) }), { permission: "settings.whatsapp.view" })
