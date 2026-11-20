import { ok, validationError } from "@/lib/api/responses"
import { queryToObject } from "@/lib/api/query"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { portfolioQuerySchema } from "@/features/clients/schemas"
import { listPortfolio } from "@/features/clients/services/portfolio-service"

/**
 * GET /api/{slug}/clients/portfolio — Minha carteira (issue #49): os clientes da pessoa em ordem de
 * prioridade ou, para quem não tem a carteira restrita, os da equipe (`visao=equipe`; senão 403).
 * Exige "Ver a Minha carteira" (`clients.portfolio`).
 */
export const GET = withCompanyRoute(
    async ({ req, ctx }) => {
        const parsed = portfolioQuerySchema.safeParse(queryToObject(req.nextUrl.searchParams, ["compras", "vendedor", "classe", "recompra", "alerta", "importancia"]))
        if (!parsed.success) return validationError(parsed.error)
        return ok(await listPortfolio(ctx, parsed.data))
    },
    { permission: "clients.portfolio" },
)
