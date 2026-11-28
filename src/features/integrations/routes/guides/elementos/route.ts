import { ok } from "@/lib/api/responses"
import { withAuthRoute } from "@/lib/auth/route"
import { listGuideTargets } from "@/features/guides/services/guide-service"


/** GET /api/integrations/guides/elementos?rota=/{empresa}/dashboard — elementos destacáveis da tela (inclui menu e moldura). */
export const GET = withAuthRoute(async ({ req }) => ok(listGuideTargets(req.nextUrl.searchParams.get("rota") ?? "")), { permission: "integrations.guides.view" })
