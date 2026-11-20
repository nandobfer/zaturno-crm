import { withAuthRoute } from "@/lib/auth/route"
import { ok } from "@/lib/api/responses"
import { getAiProviderStatuses } from "@/lib/ai/catalog"

/** GET /api/ai/providers/status — situação de cada provedor para a escolha nos usos de IA. */
export const GET = withAuthRoute(async () => ok(await getAiProviderStatuses()), { permission: "integrations.ai.view" })
