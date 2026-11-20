import { ok } from "@/lib/api/responses"
import { learningRoute } from "@/features/learning/services/route"
import { parseBody } from "@/lib/auth/company-route"
import { videoAbortSchema } from "@/features/learning/schemas/learning.schema"
import { abortVideoUpload } from "@/features/learning/services/media-service"

/** POST /api/learning/video/abort — envio do vídeo da aula em partes (multipart), direto do navegador ao storage. */
export const POST = learningRoute(async ({ req }) => {
    const body = await parseBody(req, videoAbortSchema)
    if (!body.ok) return body.response
    return ok(await abortVideoUpload(body.data))
})
