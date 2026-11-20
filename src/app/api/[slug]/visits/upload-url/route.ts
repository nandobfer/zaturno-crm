import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { visitUploadUrlSchema } from "@/features/visits/schemas"
import { createVisitPhotoUploadUrl } from "@/features/visits/services/visit-checkin-service"

export const runtime = "nodejs"

/** POST /api/{slug}/visits/upload-url — URL assinada para o aparelho enviar uma foto da visita direto ao storage (issue #51). */
export const POST = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, visitUploadUrlSchema)
        if (!body.ok) return body.response
        return ok(await createVisitPhotoUploadUrl(ctx, body.data))
    },
    { permission: "visits.checkin" },
)
