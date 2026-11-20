import { ok } from "@/lib/api/responses"
import { withAuthRoute } from "@/lib/auth/route"
import { parseBody } from "@/lib/auth/company-route"
import { myProfileSchema } from "@/features/users/schemas"
import { updateMyProfile } from "@/features/users/services/profile-service"

/** PUT /api/users/me/profile — "Meu perfil" › Dados gerais (nome e celular) de quem está logado; só exige login (#298). */
export const PUT = withAuthRoute(async ({ req, auth }) => {
    const body = await parseBody(req, myProfileSchema)
    if (!body.ok) return body.response
    return ok(await updateMyProfile(auth, body.data))
})
