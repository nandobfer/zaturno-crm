import { withAuthRoute } from "@/lib/auth/route"
import { ok } from "@/lib/api/responses"
import { runBootstrap } from "@/features/engramind/server/bootstrap"

/** POST /api/engramind/connection/bootstrap — executa (ou repete) a configuração automática. */
export const POST = withAuthRoute(async ({ auth }) => ok(await runBootstrap(auth.userId)), { permission: "integrations.engramind.edit" })
