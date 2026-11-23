import { ok } from "@/lib/api/responses"
import { withAuthRoute } from "@/lib/auth/route"
import { getGuideWindow } from "@/features/guides/services/guide-window"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/guides/janela — largura e altura do painel do guia (ZC-24), configuradas na integração Guias. */
export const GET = withAuthRoute(async () => ok(await getGuideWindow()))
