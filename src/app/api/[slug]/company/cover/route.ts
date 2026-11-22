import { fail, ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { coverFocusSchema } from "@/features/companies/schemas"
import { removeCompanyCover, updateCompanyCoverFocus, uploadCompanyCover } from "@/features/companies/services/company-service"

/** Capa do cartão do hub da empresa da rota (aba Tema de Cadastros › Empresa, `company.data.edit`). */
export const POST = withCompanyRoute(
    async ({ req, ctx }) => {
        const form = await req.formData().catch(() => null)
        const file = form?.get("file")
        if (!(file instanceof File)) return fail(400, "Envie o arquivo da capa no campo \"file\"", "MISSING_FILE")
        const focus = coverFocusSchema.safeParse({ focoX: Number(form?.get("focoX") ?? 50), focoY: Number(form?.get("focoY") ?? 50) })
        if (!focus.success) return fail(400, "Enquadramento inválido", "INVALID_FOCUS")
        return ok(await uploadCompanyCover(String(ctx.companyId), file, focus.data, { userId: ctx.auth.userId, authId: ctx.auth.authId }))
    },
    { permission: "company.data.edit" },
)

export const PATCH = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, coverFocusSchema)
        if (!body.ok) return body.response
        return ok(await updateCompanyCoverFocus(String(ctx.companyId), body.data, { userId: ctx.auth.userId, authId: ctx.auth.authId }))
    },
    { permission: "company.data.edit" },
)

export const DELETE = withCompanyRoute(
    async ({ ctx }) => ok(await removeCompanyCover(String(ctx.companyId), { userId: ctx.auth.userId, authId: ctx.auth.authId })),
    { permission: "company.data.edit" },
)
