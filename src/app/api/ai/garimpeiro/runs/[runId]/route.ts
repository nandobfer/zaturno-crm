import { withAuthRoute } from "@/lib/auth/route"
import { AuthorizationError } from "@/lib/auth/errors"
import { ok } from "@/lib/api/responses"
import { getRunDetail } from "@/features/garimpeiro/services/run-service"

/** GET /api/ai/garimpeiro/runs/{runId} — detalhe de uma execução de qualquer empresa (aba global, ZC-50). */
export const GET = withAuthRoute<{ runId: string }>(
    async ({ auth, params }) => {
        if (auth.companyAccess !== "all") throw new AuthorizationError(403)
        return ok(await getRunDetail(params.runId, null))
    },
    { permission: "integrations.ai.view" },
)
