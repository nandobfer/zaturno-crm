import type { AuthContext } from "./context"
import { AuthorizationError } from "./errors"

/**
 * Empresa pendente (ZC-11): quem entrou pela primeira vez com o Google nasce sem empresa e com `users.empresaPendente`.
 * Até criar a própria empresa ("Crie sua empresa"), toda API autenticada responde 403 `COMPANY_SETUP_REQUIRED` nos
 * mesmos pontos do aceite dos termos (wrappers, guardas e `/api/pusher/auth`) e as telas do app mostram a criação no
 * lugar do conteúdo. Ficam de fora só as rotas declaradas com `allowPendingCompany` (a própria conta, os termos e a
 * criação da empresa). Conta criada pelo administrador nunca tem a marca.
 */

export const COMPANY_SETUP_REQUIRED_CODE = "COMPANY_SETUP_REQUIRED"
export const COMPANY_SETUP_REQUIRED_MESSAGE = "Crie sua empresa para continuar."

/** A pessoa logada (perfil real: `auth.user` nunca é simulado) ainda precisa criar a própria empresa? */
export function isCompanySetupPending(auth: Pick<AuthContext, "user">): boolean {
    // `?.`: contextos montados à mão (scripts e testes) podem vir sem o perfil.
    return auth.user?.empresaPendente === true
}

/** @throws {AuthorizationError} 403 `COMPANY_SETUP_REQUIRED` com a empresa pendente. */
export function assertCompanySetupDone(auth: Pick<AuthContext, "user">): void {
    if (isCompanySetupPending(auth)) throw new AuthorizationError(403, COMPANY_SETUP_REQUIRED_MESSAGE, [], COMPANY_SETUP_REQUIRED_CODE)
}
