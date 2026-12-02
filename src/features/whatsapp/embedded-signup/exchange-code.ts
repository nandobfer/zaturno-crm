import { graphRequest } from "../meta/graph-client"
import type { ValidationFailure } from "../meta/account-validation"

/**
 * Troca do `code` do Cadastro incorporado pelo token de negócio (servidor → servidor, ZC-81):
 * `GET /{versão}/oauth/access_token` com `client_id`/`client_secret` do App do Zaturno. O code vale ~30 s e uma vez só.
 * Nunca lança; o code, o secret e o token nunca vão para log nem debug (o `graphRequest` registra só o caminho).
 */

interface AccessTokenBody {
    access_token?: string
}

export async function exchangeCodeForToken(code: string, app: { appId: string; appSecret: string }): Promise<{ ok: true; accessToken: string } | ValidationFailure> {
    const result = await graphRequest<AccessTokenBody>("oauth/access_token", {
        query: { client_id: app.appId, client_secret: app.appSecret, code },
        label: "Trocar código do Cadastro incorporado",
    })
    if (!result.ok) {
        const { error } = result
        if (error.httpStatus === 0 || error.httpStatus >= 500) {
            return { ok: false, code: "META_UNAVAILABLE", reason: "A Meta não respondeu ao trocar o código. Tente conectar de novo.", retryable: true }
        }
        if (error.code === 101 || (error.code === 190 && !/code/i.test(error.message))) {
            return { ok: false, code: "APP_CREDENTIALS_INVALID", reason: "App do Zaturno recusado pela Meta. Avise o administrador do Zaturno.", retryable: false }
        }
        return { ok: false, code: "EMBEDDED_SIGNUP_CODE_INVALID", reason: "O código da Meta expirou ou já foi usado. Conecte de novo.", retryable: false }
    }
    const accessToken = typeof result.data.access_token === "string" ? result.data.access_token.trim() : ""
    if (!accessToken) return { ok: false, code: "META_UNAVAILABLE", reason: "A Meta não devolveu o acesso ao número. Conecte de novo.", retryable: true }
    return { ok: true, accessToken }
}
