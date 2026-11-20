import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { listCompanyMembers } from "@/features/users/services/company-members"

/**
 * GET /api/{slug}/members — usuários ativos com acesso à empresa (id, nome, filiais), para os
 * seletores de vendedor/responsável. Sem e-mail: só o necessário para escolher.
 */
export const GET = withCompanyRoute(
    async ({ ctx }) => {
        const members = await listCompanyMembers(ctx.companyId)
        return ok(members.map(({ id, nome, filiais }) => ({ id, nome, filiais })))
    },
    { anyPermission: ["clients.view", "funnel.view", "conversations.view", "campaigns.view", "dashboard.team"] },
)
