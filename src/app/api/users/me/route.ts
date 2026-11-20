import { ok } from "@/lib/api/responses"
import { withAuthRoute } from "@/lib/auth/route"
import { buildCurrentUser } from "@/features/users/services/me-service"

/** GET /api/users/me — usuário autenticado, cargos, permissões efetivas e empresas vinculadas. */
export const GET = withAuthRoute(async ({ auth }) => ok(await buildCurrentUser(auth)))
