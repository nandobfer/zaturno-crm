import { fail, ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { uploadCompanyLogo } from "@/features/companies/services/company-service"

/** POST /api/{slug}/company/logo — logo da empresa da rota (aba Tema de Cadastros › Empresa, `company.data.edit`). */
export const POST = withCompanyRoute(
    async ({ req, ctx }) => {
        const form = await req.formData().catch(() => null)
        const file = form?.get("file")
        if (!(file instanceof File)) return fail(400, "Envie o arquivo do logo no campo \"file\"", "MISSING_FILE")
        return ok(await uploadCompanyLogo(String(ctx.companyId), file, { userId: ctx.auth.userId, authId: ctx.auth.authId }))
    },
    { permission: "company.data.edit" },
)
