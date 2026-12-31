import { ok, validationError } from "@/lib/api/responses"
import { queryToObject } from "@/lib/api/query"
import { type CompanyRouteHandler, DomainError } from "@/lib/auth/company-route"
import { observeDashboard } from "@/lib/analytics/metrics"
import { dashboardSchema } from "./schemas"
import { query, type View } from "./query"
import { history } from "../reconciliation/query"
export const dashboardRoute =
    (view: View | "reconciliations" | "detail"): CompanyRouteHandler<Record<string, string>> =>
    async ({ ctx, req, params }) => {
        const input = dashboardSchema.safeParse(queryToObject(req.nextUrl.searchParams))
        if (!input.success) return validationError(input.error)
        if (view === "detail" && !/^[a-f\d]{24}$/.test(params.id ?? "")) throw new DomainError(404, "Conferência não encontrada")
        const start = Date.now()
        try {
            const result =
                view === "detail" || view === "reconciliations"
                    ? await history(ctx, input.data, view === "detail" ? params.id : undefined)
                    : await query(ctx, input.data, view)
            observeDashboard("ads_painel", input.data.interacao, start)
            return ok(result)
        } catch (e) {
            observeDashboard("ads_painel", "erro", start)
            throw e
        }
    }
