import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { dbConnect } from "@/lib/db"
import { companyHasBranches } from "@/features/clients/services/client-access"

/**
 * GET /api/{slug}/branches/summary — `{ possuiFiliais }`: se a EMPRESA tem filiais ativas,
 * independentemente do escopo de quem pergunta. Decide se os formulários mostram (e exigem) a
 * filial; a lista de filiais visíveis continua em `/api/{slug}/branches`.
 */
export const GET = withCompanyRoute(
    async ({ ctx }) => {
        await dbConnect()
        return ok({ possuiFiliais: await companyHasBranches(ctx.companyId) })
    },
    { anyPermission: ["clients.view", "funnel.view", "conversations.view", "campaigns.view", "offers.view", "dashboard.view"] },
)
