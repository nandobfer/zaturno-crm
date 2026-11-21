import type { NextRequest } from "next/server"
import { created, fail } from "@/lib/api/responses"
import { DomainError, parseBody } from "@/lib/auth/company-route"
import { logger } from "@/lib/logger"
import { signUpWithCompanySchema } from "@/features/auth/schemas"
import { errorMetadata, registerAccountWithCompany } from "@/features/auth/services/account-signup"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/**
 * POST /api/auth/register — autocadastro (rota pública, fora da sessão): cria a empresa e a conta juntas (ZC-11), a
 * conta com o perfil padrão da integração Autenticação e vinculada só à empresa criada. 201 criadas; 400 dados
 * inválidos; 409 `EMAIL_TAKEN`, `SLUG_TAKEN` ou `LEGAL_VERSION_OUTDATED`; 503 cadastro indisponível. Depois do 201, a
 * tela entra com o mesmo e-mail e senha.
 */
export async function POST(req: NextRequest) {
    const body = await parseBody(req, signUpWithCompanySchema)
    if (!body.ok) return body.response
    try {
        return created(await registerAccountWithCompany(body.data))
    } catch (error) {
        if (error instanceof DomainError) return fail(error.status, error.message, error.code)
        logger.error({ route: "auth/register", method: "POST", ...errorMetadata(error) }, "Falha ao criar conta")
        return fail(500, "Não foi possível criar sua conta. Tente novamente.")
    }
}
