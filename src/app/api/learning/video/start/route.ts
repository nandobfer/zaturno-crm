import { ok } from "@/lib/api/responses"
import { learningRoute } from "@/features/learning/services/route"
import { parseBody } from "@/lib/auth/company-route"
import { videoStartSchema } from "@/features/learning/schemas/learning.schema"
import { startVideoUpload } from "@/features/learning/services/media-service"

/** POST /api/learning/video/start — envio do vídeo da aula em partes (multipart), direto do navegador ao storage. */
export const POST = learningRoute(async ({ req }) => {
    const body = await parseBody(req, videoStartSchema)
    if (!body.ok) return body.response
    return ok(await startVideoUpload(body.data))
})
