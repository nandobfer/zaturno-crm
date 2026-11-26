import { withAuthRoute } from "@/lib/auth/route"
import { AuthorizationError } from "@/lib/auth/errors"
import { paginated } from "@/lib/api/responses"
import { listGlobalRuns } from "@/features/garimpeiro/services/run-service"
import { parseRunsQuery } from "@/features/garimpeiro/utils/runs-query"

/**
 * GET /api/ai/garimpeiro/runs — execuções do Agente Garimpeiro de todas as empresas (ou de uma, `?empresa=`), na aba
 * global de Integrações › IA (ZC-50). Exige acesso a todas as empresas, como as demais leituras globais da IA.
 */
export const GET = withAuthRoute(
    async ({ req, auth }) => {
        if (auth.companyAccess !== "all") throw new AuthorizationError(403)
        const query = parseRunsQuery(req.nextUrl.searchParams)
        const result = await listGlobalRuns(query)
        return paginated(result.items, { page: result.page, limit: result.pageSize, total: result.total })
    },
    { permission: "integrations.ai.view" },
)
