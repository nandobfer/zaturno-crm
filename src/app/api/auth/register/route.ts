import type { NextRequest } from "next/server"
import { created, fail } from "@/lib/api/responses"
import { DomainError, parseBody } from "@/lib/auth/company-route"
import { logger } from "@/lib/logger"
import { signUpSchema } from "@/features/auth/schemas"
import { errorMetadata, registerAccount } from "@/features/auth/services/account-signup"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/**
 * POST /api/auth/register — autocadastro (rota pública, fora da sessão): cria a conta com o perfil padrão
 * da integração Autenticação. 201 criada; 400 dados inválidos; 409 e-mail já usado; 503 cadastro
 * indisponível (sem perfil padrão). Depois do 201, a tela entra com o mesmo e-mail e senha.
 */
export async function POST(req: NextRequest) {
    const body = await parseBody(req, signUpSchema)
    if (!body.ok) return body.response
    try {
        return created(await registerAccount(body.data))
    } catch (error) {
        if (error instanceof DomainError) return fail(error.status, error.message, error.code)
        logger.error({ route: "auth/register", method: "POST", ...errorMetadata(error) }, "Falha ao criar conta")
        return fail(500, "Não foi possível criar sua conta. Tente novamente.")
    }
}
