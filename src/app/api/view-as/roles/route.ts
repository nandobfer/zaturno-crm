import { ok } from "@/lib/api/responses"
import { withAuthRoute } from "@/lib/auth/route"
import { listViewAsRoles } from "@/features/view-as/services/view-as-service"

/** GET /api/view-as/roles — perfis ativos por posição para o "Visualizar como" (coringa real). */
export const GET = withAuthRoute(async () => ok(await listViewAsRoles()), { realAdministratorOnly: true })
