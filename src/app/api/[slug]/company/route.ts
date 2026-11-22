import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { ownCompanyUpdateSchema } from "@/features/companies/schemas"
import { getCompany, updateCompany } from "@/features/companies/services/company-service"

/**
 * Cadastro da PRÓPRIA empresa (ZC-17, menu Cadastros › Empresa). A empresa é sempre a do slug: abas Dados gerais
 * (nome e identificador) e Tema (cores, descrição, ícone e menu). "Empresa ativa" fica na Administração (o campo é
 * descartado pelo schema). GET `company.data.view`; PATCH `company.data.edit`.
 */
export const GET = withCompanyRoute(async ({ ctx }) => ok(await getCompany(String(ctx.companyId))), { permission: "company.data.view" })

export const PATCH = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, ownCompanyUpdateSchema)
        if (!body.ok) return body.response
        return ok(await updateCompany(String(ctx.companyId), body.data, { userId: ctx.auth.userId, authId: ctx.auth.authId }))
    },
    { permission: "company.data.edit" },
)
