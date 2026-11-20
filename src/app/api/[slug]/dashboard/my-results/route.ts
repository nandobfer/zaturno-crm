import { ok, validationError } from "@/lib/api/responses"
import { queryToObject } from "@/lib/api/query"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { dashboardQuerySchema } from "@/features/dashboard/schemas"
import { myResults } from "@/features/dashboard/services/my-results"

/** GET /api/{slug}/dashboard/my-results?periodo&de&ate&campanha&filial — sempre com companyId + escopo. */
export const GET = withCompanyRoute(
    async ({ req, ctx }) => {
        const parsed = dashboardQuerySchema.safeParse(queryToObject(req.nextUrl.searchParams, ["campanha", "filial"]))
        if (!parsed.success) return validationError(parsed.error)
        return ok(await myResults(ctx, parsed.data))
    },
    { permission: "dashboard.view" },
)
