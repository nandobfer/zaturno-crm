import { withAuthRoute } from "@/lib/auth/route"
import { ok } from "@/lib/api/responses"
import { getConnectionState } from "@/features/engramind/server/connection"

/** GET /api/engramind/connection — estado da integração (sem segredos), saúde do contexto e pendências. */
export const GET = withAuthRoute(async () => ok(await getConnectionState()), { permission: "integrations.engramind.view" })
