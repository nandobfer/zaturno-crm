import { ok, validationError } from "@/lib/api/responses"
import { queryToObject } from "@/lib/api/query"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { companyUserLookupSchema } from "@/features/company-users/schemas"
import { lookupCompanyUser } from "@/features/company-users/services/company-user-service"

/** GET /api/{slug}/users/lookup?email= — o e-mail já tem conta? Só o mínimo (`company.users.edit`). */
export const GET = withCompanyRoute(
    async ({ req, ctx }) => {
        const parsed = companyUserLookupSchema.safeParse(queryToObject(req.nextUrl.searchParams))
        if (!parsed.success) return validationError(parsed.error)
        return ok(await lookupCompanyUser(ctx, parsed.data.email))
    },
    { permission: "company.users.edit" },
)
