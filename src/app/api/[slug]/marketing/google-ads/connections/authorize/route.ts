import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { GOOGLE_ADS_CALLBACK_PATH, GOOGLE_ADS_SESSION_COOKIE, GOOGLE_PROCESSING } from "@/features/marketing/google-ads/constants"
import { authorizeSchema } from "@/features/marketing/google-ads/schemas"
import { startAuthorization } from "@/features/marketing/google-ads/services/connection-service"

/** POST — inicia a autorização no Google e devolve o endereço dela. O cookie prende o retorno a este navegador. */
export const POST = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, authorizeSchema)
        if (!body.ok) return body.response
        const { url, sessao } = await startAuthorization(ctx, body.data.conexaoId)
        const response = ok({ url })
        response.cookies.set(GOOGLE_ADS_SESSION_COOKIE, sessao, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: GOOGLE_ADS_CALLBACK_PATH, maxAge: GOOGLE_PROCESSING.oauthMs / 1000 })
        return response
    },
    { permission: "marketing.configure" },
)
