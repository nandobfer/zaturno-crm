import { ok, validationError } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { citySuggestionsQuerySchema } from "@/features/campaigns/schemas"
import { suggestCities } from "@/features/campaigns/services/city-suggestion-service"

/** GET /api/{slug}/campaigns/city-suggestions?q=&ufs= — cidades da base de clientes para o segmento. */
export const GET = withCompanyRoute(
    async ({ req, ctx }) => {
        const params = req.nextUrl.searchParams
        const parsed = citySuggestionsQuerySchema.safeParse({ q: params.get("q") ?? "", ufs: params.get("ufs") ?? undefined })
        if (!parsed.success) return validationError(parsed.error)
        return ok(await suggestCities(ctx, parsed.data))
    },
    { permission: "campaigns.edit" },
)
