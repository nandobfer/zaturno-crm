import { fail, ok } from "@/lib/api/responses"
import { parseBody } from "@/lib/auth/company-route"
import { withAuthRoute } from "@/lib/auth/route"
import { coverFocusSchema } from "@/features/companies/schemas"
import { removeCompanyCover, updateCompanyCoverFocus, uploadCompanyCover } from "@/features/companies/services/company-service"

/** POST /api/companies/{id}/cover — multipart `file` (JPG/PNG/WebP, até 2 MB) + `focoX`/`focoY` (0 a 100). */
export const POST = withAuthRoute<{ id: string }>(
    async ({ req, auth, params }) => {
        const form = await req.formData().catch(() => null)
        const file = form?.get("file")
        if (!(file instanceof File)) return fail(400, "Envie o arquivo da capa no campo \"file\"", "MISSING_FILE")
        const focus = coverFocusSchema.safeParse({ focoX: Number(form?.get("focoX") ?? 50), focoY: Number(form?.get("focoY") ?? 50) })
        if (!focus.success) return fail(400, "Enquadramento inválido", "INVALID_FOCUS")
        return ok(await uploadCompanyCover(params.id, file, focus.data, { userId: auth.userId, authId: auth.authId }))
    },
    { permission: "companies.edit" },
)

/** PATCH /api/companies/{id}/cover — reenquadra a capa atual. */
export const PATCH = withAuthRoute<{ id: string }>(
    async ({ req, auth, params }) => {
        const body = await parseBody(req, coverFocusSchema)
        if (!body.ok) return body.response
        return ok(await updateCompanyCoverFocus(params.id, body.data, { userId: auth.userId, authId: auth.authId }))
    },
    { permission: "companies.edit" },
)

/** DELETE /api/companies/{id}/cover — remove a capa (o cartão volta à cor da marca). */
export const DELETE = withAuthRoute<{ id: string }>(
    async ({ auth, params }) => ok(await removeCompanyCover(params.id, { userId: auth.userId, authId: auth.authId })),
    { permission: "companies.edit" },
)
