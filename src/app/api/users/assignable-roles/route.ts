import { ok } from "@/lib/api/responses"
import { withAuthRoute } from "@/lib/auth/route"
import { listAssignableRoles } from "@/features/users/services/user-admin-service"

/**
 * GET /api/users/assignable-roles — cargos ativos, com os que o solicitante não pode conceder.
 * Lido pelo cadastro individual (`users.edit`) e pelo cadastro em lote (`users.invite_batch`).
 */
export const GET = withAuthRoute(async ({ auth }) => ok(await listAssignableRoles(auth)), { anyPermission: ["users.edit", "users.invite_batch"] })
