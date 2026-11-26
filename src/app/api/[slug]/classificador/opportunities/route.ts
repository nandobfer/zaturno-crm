import { ok, validationError } from "@/lib/api/responses"
import { queryToObject } from "@/lib/api/query"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { opportunitiesQuerySchema } from "@/features/classificador/schemas"
import { listOpportunities } from "@/features/classificador/services/opportunities-service"

/** GET /api/{slug}/classificador/opportunities — clientes no momento de recompra ou atrasados (escopo). */
export const GET = withCompanyRoute(
    async ({ req, ctx }) => {
        const parsed = opportunitiesQuerySchema.safeParse(queryToObject(req.nextUrl.searchParams, ["classe", "recompra", "filial", "vendedor"]))
        if (!parsed.success) return validationError(parsed.error)
        return ok(await listOpportunities(ctx, parsed.data))
    },
    { permission: "classificador.opportunities" },
)
