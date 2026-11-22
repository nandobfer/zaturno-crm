import { ok } from "@/lib/api/responses"
import { withAssistantRoute } from "@/features/assistant/server/route"
import { getAssistantStatus } from "@/features/assistant/server/status"

export const dynamic = "force-dynamic"

/** GET /api/assistant/status — o assistente está disponível? Nome de exibição e se a pessoa configura. */
export const GET = withAssistantRoute(async ({ auth }) => ok(await getAssistantStatus(auth)))
