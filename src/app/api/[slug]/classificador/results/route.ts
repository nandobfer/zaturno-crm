import { ok, validationError } from "@/lib/api/responses"
import { queryToObject } from "@/lib/api/query"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { resultsQuerySchema } from "@/features/classificador/schemas"
import { getIndicationResults } from "@/features/classificador/services/results-service"

/** GET /api/{slug}/classificador/results — taxa de resposta dos indicados × não indicados (filiais do escopo). */
export const GET = withCompanyRoute(
    async ({ req, ctx }) => {
        const parsed = resultsQuerySchema.safeParse(queryToObject(req.nextUrl.searchParams, ["campanha", "motivo", "classe"]))
        if (!parsed.success) return validationError(parsed.error)
        return ok(await getIndicationResults(ctx, parsed.data))
    },
    { permission: "classificador.results" },
)
