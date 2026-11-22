import { ok } from "@/lib/api/responses"
import { withAuthRoute } from "@/lib/auth/route"
import { buildCompanyContext } from "@/lib/auth/context"
import { findActiveCompanyBySlug } from "@/lib/auth/server"
import { buildCurrentUser } from "@/features/users/services/me-service"

/**
 * GET /api/users/me — usuário autenticado, cargos, permissões efetivas e empresas vinculadas.
 * `?slug=`: perfis, permissões e escopos válidos NESSA empresa (perfil por empresa, ZC-17). Empresa inexistente
 * ou sem acesso cai nos globais (a página da empresa já responde 404 por conta própria).
 */
// Liberada com o aceite dos termos pendente (ZC-9): a moldura da tela de aceite lê o usuário logado.
export const GET = withAuthRoute(
    async ({ req, auth }) => {
        const slug = req.nextUrl?.searchParams.get("slug")?.trim().toLowerCase()
        const company = slug ? await findActiveCompanyBySlug(slug) : null
        const companyCtx = company ? buildCompanyContext(auth, company) : null
        return ok(await buildCurrentUser(auth, companyCtx?.auth))
    },
    { allowPendingTerms: true, allowPendingCompany: true },
)
