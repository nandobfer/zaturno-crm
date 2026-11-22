import { created, ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { OWN_BRANCHES_READ_KEYS } from "@/features/companies/constants"
import { regionInputSchema } from "@/features/companies/schemas"
import { createRegion, listRegions } from "@/features/companies/services/region-service"

/** Regionais da empresa da rota (aba Regionais de Cadastros › Empresa). */
export const GET = withCompanyRoute(async ({ ctx }) => ok(await listRegions(String(ctx.companyId))), { anyPermission: OWN_BRANCHES_READ_KEYS })

export const POST = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, regionInputSchema)
        if (!body.ok) return body.response
        return created(await createRegion(String(ctx.companyId), body.data, { userId: ctx.auth.userId, authId: ctx.auth.authId }))
    },
    { permission: "company.branches.edit" },
)
