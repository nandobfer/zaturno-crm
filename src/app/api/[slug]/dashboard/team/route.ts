import { ok, validationError } from "@/lib/api/responses"
import { queryToObject } from "@/lib/api/query"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { dashboardQuerySchema } from "@/features/dashboard/schemas"
import { team } from "@/features/dashboard/services/team"

/** GET /api/{slug}/dashboard/team?periodo&de&ate&campanha&filial — sempre com companyId + escopo. */
export const GET = withCompanyRoute(
    async ({ req, ctx }) => {
        const parsed = dashboardQuerySchema.safeParse(queryToObject(req.nextUrl.searchParams, ["campanha", "filial"]))
        if (!parsed.success) return validationError(parsed.error)
        return ok(await team(ctx, parsed.data))
    },
    { permission: "dashboard.team" },
)
