import { ok } from "@/lib/api/responses"
import { withAuthRoute } from "@/lib/auth/route"
import { parseBody } from "@/lib/auth/company-route"
import { photoBodySchema } from "@/features/users/schemas"
import { confirmMyPhoto, presignMyPhoto, removeMyPhoto } from "@/features/users/services/profile-service"

/** POST /api/users/me/photo — `acao: "presign"` devolve o PUT assinado; `acao: "confirm"` grava a foto enviada (#298). */
export const POST = withAuthRoute(async ({ req, auth }) => {
    const body = await parseBody(req, photoBodySchema)
    if (!body.ok) return body.response
    if (body.data.acao === "presign") return ok(await presignMyPhoto(auth, body.data))
    return ok(await confirmMyPhoto(auth, body.data))
})

/** DELETE /api/users/me/photo — remove a foto (volta às iniciais). */
export const DELETE = withAuthRoute(async ({ auth }) => {
    await removeMyPhoto(auth)
    return ok({ fotoUrl: "" })
})
