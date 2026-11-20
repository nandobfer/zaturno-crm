import { ok } from "@/lib/api/responses"
import { learningRoute } from "@/features/learning/services/route"
import { parseBody } from "@/lib/auth/company-route"
import { videoCompleteSchema } from "@/features/learning/schemas/learning.schema"
import { completeVideoUpload } from "@/features/learning/services/media-service"

/** POST /api/learning/video/complete — envio do vídeo da aula em partes (multipart), direto do navegador ao storage. */
export const POST = learningRoute(async ({ req, auth }) => {
    const body = await parseBody(req, videoCompleteSchema)
    if (!body.ok) return body.response
    void auth
    return ok(await completeVideoUpload(body.data, auth))
})
