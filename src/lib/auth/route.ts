import type { NextRequest } from "next/server"
import { fail } from "@/lib/api/responses"
import { logApiError } from "@/lib/logger"
import type { PermissionKey } from "@/lib/permissions/catalog"
import { DomainError } from "./company-route"
import type { AuthContext } from "./context"
import { AuthorizationError, authErrorResponse, isAuthorizationError } from "./errors"
import { getAuthContext, requireRealAdministrator } from "./server"
import { assertTermsAccepted } from "./terms"
import { assertCompanySetupDone } from "./company-setup"
import { runWithViewAs } from "./view-as-store"

/**
 * Wrapper das rotas GLOBAIS autenticadas (administração: empresas, usuários, cargos,
 * integrações, auditoria). 401 → 403. Sem empresa.
 */
export interface AuthRouteOptions {
    permission?: PermissionKey
    anyPermission?: readonly PermissionKey[]
    administratorOnly?: boolean
    /**
     * Avalia o usuário REAL, ignorando a simulação ("visualizar como"), e exige o coringa de
     * verdade. Só para o próprio seletor da simulação (`/api/view-as/*`).
     */
    realAdministratorOnly?: boolean
    /**
     * Atende mesmo com o aceite dos termos pendente (ZC-9). Só as rotas da própria conta usadas pela tela de aceite
     * (`/api/users/me`, `/api/users/me/terms*`); as demais respondem 403 `TERMS_ACCEPTANCE_REQUIRED`.
     */
    allowPendingTerms?: boolean
    /**
     * Atende mesmo com a empresa pendente (primeiro login com Google, ZC-11). Só as rotas da própria conta, dos termos
     * e da criação da empresa (`/api/users/me`, `/api/users/me/terms*`, `/api/users/me/company`); as demais
     * respondem 403 `COMPANY_SETUP_REQUIRED`.
     */
    allowPendingCompany?: boolean
}

export interface AuthRouteArgs<P extends Record<string, string | string[]>> {
    req: NextRequest
    auth: AuthContext
    params: P
}

export function withAuthRoute<P extends Record<string, string | string[]> = Record<string, never>>(
    handler: (args: AuthRouteArgs<P>) => Promise<Response>,
    options: AuthRouteOptions = {},
) {
    return async (req: NextRequest, context: { params: Promise<P> }) => {
        let auth: AuthContext | undefined
        try {
            auth = options.realAdministratorOnly ? await requireRealAdministrator() : await getAuthContext()
            if (!options.allowPendingTerms) await assertTermsAccepted(auth)
            if (!options.allowPendingCompany) assertCompanySetupDone(auth)
            if (options.administratorOnly && !auth.isAdministrator) throw new AuthorizationError(403)
            if (options.permission && !auth.can(options.permission)) throw new AuthorizationError(403)
            if (options.anyPermission && !auth.canAny(options.anyPermission)) throw new AuthorizationError(403)
            const params = context?.params ? await context.params : ({} as P)
            const current = auth
            return await runWithViewAs(options.realAdministratorOnly ? null : current.viewAs?.marker, () => handler({ req, auth: current, params }))
        } catch (error) {
            if (isAuthorizationError(error)) return authErrorResponse(error)
            if (error instanceof DomainError) return fail(error.status, error.message, error.code, error.details)
            logApiError({ route: req.nextUrl?.pathname ?? "", method: req.method, error, userId: auth?.userId })
            return fail(500, "Erro interno. Tente novamente.")
        }
    }
}
