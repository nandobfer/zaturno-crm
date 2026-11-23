import { ok } from "@/lib/api/responses"
import { withAuthRoute } from "@/lib/auth/route"
import { listGuideRoutes } from "@/features/guides/services/guide-service"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/integrations/guides/rotas — telas autenticadas que aceitam guia, com o guia existente de cada uma. */
export const GET = withAuthRoute(async () => ok(await listGuideRoutes()), { permission: "integrations.guides.view" })
