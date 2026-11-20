import { ok, validationError } from "@/lib/api/responses"
import { queryToObject } from "@/lib/api/query"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { dashboardQuerySchema } from "@/features/dashboard/schemas"
import { results } from "@/features/dashboard/services/results"

/** GET /api/{slug}/dashboard/results?periodo&de&ate&campanha&filial — sempre com companyId + escopo. */
export const GET = withCompanyRoute(
    async ({ req, ctx }) => {
        const parsed = dashboardQuerySchema.safeParse(queryToObject(req.nextUrl.searchParams, ["campanha", "filial"]))
        if (!parsed.success) return validationError(parsed.error)
        return ok(await results(ctx, parsed.data))
    },
    { permission: "dashboard.results" },
)
