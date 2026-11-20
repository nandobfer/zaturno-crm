import { ok, validationError } from "@/lib/api/responses"
import { withAuthRoute } from "@/lib/auth/route"
import { viewAsBranchesQuerySchema } from "@/features/view-as/schemas"
import { listViewAsBranches } from "@/features/view-as/services/view-as-service"

/**
 * GET /api/view-as/branches?slug= — filiais ativas da empresa atual para simular um perfil
 * restrito por filial (coringa real). Empresa inexistente/inativa → 404 genérica.
 */
export const GET = withAuthRoute(
    async ({ req }) => {
        const query = viewAsBranchesQuerySchema.safeParse(Object.fromEntries(req.nextUrl.searchParams))
        if (!query.success) return validationError(query.error)
        return ok(await listViewAsBranches(query.data.slug))
    },
    { realAdministratorOnly: true },
)
