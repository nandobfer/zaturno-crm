import { ok } from "@/lib/api/responses"
import { withAuthRoute } from "@/lib/auth/route"
import { buildCurrentUser } from "@/features/users/services/me-service"

/** GET /api/users/me — usuário autenticado, cargos, permissões efetivas e empresas vinculadas. */
// Liberada com o aceite dos termos pendente (ZC-9): a moldura da tela de aceite lê o usuário logado.
export const GET = withAuthRoute(async ({ auth }) => ok(await buildCurrentUser(auth)), { allowPendingTerms: true, allowPendingCompany: true })
