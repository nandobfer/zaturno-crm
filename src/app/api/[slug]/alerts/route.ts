import { ok, validationError } from "@/lib/api/responses"
import { queryToObject } from "@/lib/api/query"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { alertListQuerySchema } from "@/features/alerts/schemas"
import { listAlerts } from "@/features/alerts/services/alert-service"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/{slug}/alerts — tela Alertas: `aba`, `visao` (Equipe só com a carteira sem restrição; senão 403), `tipo`, `responsavel`. */
export const GET = withCompanyRoute(
    async ({ req, ctx }) => {
        const parsed = alertListQuerySchema.safeParse(queryToObject(req.nextUrl.searchParams))
        if (!parsed.success) return validationError(parsed.error)
        return ok(await listAlerts(ctx, parsed.data))
    },
    { permission: "alerts.view" },
)
