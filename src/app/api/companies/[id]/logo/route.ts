import { fail, ok } from "@/lib/api/responses"
import { withAuthRoute } from "@/lib/auth/route"
import { uploadCompanyLogo } from "@/features/companies/services/company-service"

/** POST /api/companies/{id}/logo — multipart `file` (PNG/JPG/SVG/WEBP, até 1 MB), salvo no S3. */
export const POST = withAuthRoute<{ id: string }>(
    async ({ req, auth, params }) => {
        const form = await req.formData().catch(() => null)
        const file = form?.get("file")
        if (!(file instanceof File)) return fail(400, "Envie o arquivo do logo no campo \"file\"", "MISSING_FILE")
        return ok(await uploadCompanyLogo(params.id, file, { userId: auth.userId, authId: auth.authId }))
    },
    { permission: "companies.edit" },
)
