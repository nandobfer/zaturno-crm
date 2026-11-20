import { paginated, validationError } from "@/lib/api/responses"
import { withAuthRoute } from "@/lib/auth/route"
import { viewAsUsersQuerySchema } from "@/features/view-as/schemas"
import { searchViewAsUsers } from "@/features/view-as/services/view-as-service"

/**
 * GET /api/view-as/users?q=&limit= — usuários ATIVOS de todas as empresas para "Selecionar
 * usuário" (coringa real). Sem `q`: os primeiros 20 por nome. Busca por nome ou e-mail, sem
 * diferenciar acento nem maiúsculas.
 */
export const GET = withAuthRoute(
    async ({ req }) => {
        const query = viewAsUsersQuerySchema.safeParse(Object.fromEntries(req.nextUrl.searchParams))
        if (!query.success) return validationError(query.error)
        const { items, total } = await searchViewAsUsers(query.data)
        return paginated(items, { page: 1, limit: query.data.limit, total })
    },
    { realAdministratorOnly: true },
)
