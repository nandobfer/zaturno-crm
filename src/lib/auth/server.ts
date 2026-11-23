import { cache } from "react"
import { dbConnect } from "@/lib/db"
import { User } from "@/lib/db/models/User"
import { Company } from "@/lib/db/models/Company"
import type { PermissionKey } from "@/lib/permissions/catalog"
import {
    buildAuthContext,
    buildCompanyContext,
    type AuthContext,
    type AuthUserRow,
    type CompanyContext,
    type CompanySummary,
} from "./context"
import { AuthorizationError } from "./errors"
import { getAccessControl } from "./access"
import { parseCrmAssignment } from "./assignment"
import { getSessionAuthId } from "./session"
import { currentTokenPrincipal } from "./token-principal-store"
import { expandRegionalLinks } from "./regional-links"
import { withCompanyRoles } from "./company-roles"
import { assertTermsAccepted } from "./terms"
import { assertCompanySetupDone } from "./company-setup"
import {
    readViewAsRequest,
    resolveRequestViewAs,
    VIEW_AS_FORBIDDEN_MESSAGE,
    VIEW_AS_REJECTION_MESSAGES,
    type ViewAsOutcome,
} from "./view-as"

export { AuthorizationError, authErrorResponse, isAuthorizationError } from "./errors"
export type { AuthContext, CompanyContext } from "./context"

/**
 * Porta de entrada server-side da autorização.
 * - A sessão do Auth.js identifica a conta (`getSessionAuthId`: `session.user.id` = `users.authId`).
 * - Mongo guarda o PERFIL (`users`), as ATRIBUIÇÕES (cargos + vínculos, `users.atribuicao`) e as
 *   DEFINIÇÕES de cargos.
 * A cópia de permissões enviada ao navegador serve só para a tela; a decisão é sempre aqui.
 */

async function loadProfile(authId: string) {
    await dbConnect()
    return User.findOne({ authId }).lean()
}

/** Contexto REAL do usuário autenticado (sem simulação), ou `null`. */
async function loadRealAuthContext(): Promise<AuthContext | null> {
    // MCP (ZC-19): dentro de uma chamada por token pessoal, o dono do token é quem está logado.
    const authId = currentTokenPrincipal()?.authId ?? (await getSessionAuthId())
    if (!authId) return null
    const profile = await loadProfile(authId)
    if (!profile || profile.ativo === false) return null

    const assignment = parseCrmAssignment(profile.atribuicao)
    const { roles } = await getAccessControl().load(authId, assignment)
    const row: AuthUserRow = {
        _id: profile._id,
        authId,
        nome: profile.nome,
        email: profile.email,
        ativo: profile.ativo,
        cargos: roles,
        // Regionais viram filiais aqui (ponto único): o escopo `filial` já cobre o resto.
        // Perfis por empresa (ZC-17) carregados junto: o contexto da empresa troca os globais por eles.
        empresas: await withCompanyRoles(await expandRegionalLinks(assignment.extra?.empresas ?? [])),
        ultimaEmpresaId: profile.ultimaEmpresaId ? String(profile.ultimaEmpresaId) : null,
        fotoKey: profile.fotoKey ?? "",
        telefone: profile.telefone ?? "",
        aceiteTermosVersao: profile.aceiteTermos?.versao ?? null,
        empresaPendente: profile.empresaPendente === true,
    }
    return buildAuthContext(row)
}

export interface AuthResolution {
    /** Contexto efetivo (simulado quando a simulação é válida; senão o real). */
    ctx: AuthContext | null
    viewAs: ViewAsOutcome
}

/**
 * Autenticação + "visualizar como" da requisição, memoizada. Simulação recusada devolve o
 * contexto REAL com o motivo (as APIs respondem 403; as páginas seguem com o acesso real).
 */
export const getAuthResolution = cache(async (): Promise<AuthResolution> => {
    const real = await loadRealAuthContext()
    if (!real) return { ctx: null, viewAs: { status: "none" } }
    // Token pessoal do MCP não simula ninguém: o cookie de "visualizar como" do navegador é ignorado.
    if (currentTokenPrincipal()) return { ctx: real, viewAs: { status: "none" } }
    const { ctx, outcome } = await resolveRequestViewAs(real, await readViewAsRequest())
    return { ctx, viewAs: outcome }
})

/**
 * Contexto EFETIVO do usuário autenticado, ou `null` sem sessão/perfil ativo. Memoizado por
 * requisição. Para páginas: simulação recusada cai no acesso real (o cliente é avisado pela API).
 */
export async function getOptionalAuthContext(): Promise<AuthContext | null> {
    return (await getAuthResolution()).ctx
}

export type AuthEntry =
    | { status: "signed-out" }
    | { status: "no-profile" }
    | { status: "ok"; ctx: AuthContext }

/**
 * Entrada das páginas fora do `/[slug]` (`/inicio`, a página de apresentação `/` e `/administracao`): distingue "sem sessão" (vai ao
 * login) de "sessão sem perfil ativo" (perfil inexistente ou inativo), que não
 * pode ir ao login: o login devolveria o usuário logado para `/inicio` e viraria um loop.
 */
export const getAuthEntry = cache(async (): Promise<AuthEntry> => {
    const ctx = await getOptionalAuthContext()
    if (ctx) return { status: "ok", ctx }
    return (await getSessionAuthId()) ? { status: "no-profile" } : { status: "signed-out" }
})

/** Lança o 403 da simulação recusada (código `VIEW_AS_FORBIDDEN`/`VIEW_AS_INVALID`). */
export function assertViewAsAccepted(outcome: ViewAsOutcome): void {
    if (outcome.status === "forbidden") throw new AuthorizationError(403, VIEW_AS_FORBIDDEN_MESSAGE, [], "VIEW_AS_FORBIDDEN")
    if (outcome.status === "invalid") throw new AuthorizationError(403, VIEW_AS_REJECTION_MESSAGES[outcome.motivo], [], "VIEW_AS_INVALID")
}

/** @throws {AuthorizationError} 401; 403 quando a simulação pedida é recusada. */
export async function getAuthContext(): Promise<AuthContext> {
    const { ctx, viewAs } = await getAuthResolution()
    if (!ctx) throw new AuthorizationError(401)
    assertViewAsAccepted(viewAs)
    return ctx
}

/**
 * Contexto REAL de quem está logado, ignorando a simulação (seletor "Visualizar como" e
 * auditoria da simulação). @throws {AuthorizationError} 401
 */
export async function getRealAuthContext(): Promise<AuthContext> {
    const { ctx } = await getAuthResolution()
    if (!ctx) throw new AuthorizationError(401)
    return ctx.real ?? ctx
}

/** Só quem tem o coringa DE VERDADE (mesmo simulando outro perfil). */
export async function requireRealAdministrator(): Promise<AuthContext> {
    const real = await getRealAuthContext()
    if (!real.isAdministrator) throw new AuthorizationError(403, VIEW_AS_FORBIDDEN_MESSAGE, [], "VIEW_AS_FORBIDDEN")
    return real
}

/**
 * Guardas das rotas que não usam `withAuthRoute`/`withCompanyRoute` (integrações). Como os wrappers, recusam com 403
 * `TERMS_ACCEPTANCE_REQUIRED` enquanto o aceite dos termos vigentes estiver pendente (ZC-9) e com 403
 * `COMPANY_SETUP_REQUIRED` enquanto a empresa do primeiro login com Google não for criada (ZC-11).
 */
export async function requirePermission(key: PermissionKey): Promise<AuthContext> {
    const ctx = await getAuthContext()
    await assertTermsAccepted(ctx)
    assertCompanySetupDone(ctx)
    if (!ctx.can(key)) throw new AuthorizationError(403)
    return ctx
}

export async function requireAnyPermission(keys: readonly PermissionKey[]): Promise<AuthContext> {
    const ctx = await getAuthContext()
    await assertTermsAccepted(ctx)
    assertCompanySetupDone(ctx)
    if (!ctx.canAny(keys)) throw new AuthorizationError(403)
    return ctx
}

export async function requireAdministrator(): Promise<AuthContext> {
    const ctx = await getAuthContext()
    await assertTermsAccepted(ctx)
    assertCompanySetupDone(ctx)
    if (!ctx.isAdministrator) throw new AuthorizationError(403, "Acesso restrito ao Administrador")
    return ctx
}

/** Empresa ATIVA pelo slug (sem checar vínculo). */
export async function findActiveCompanyBySlug(slug: string): Promise<CompanySummary | null> {
    if (!slug) return null
    await dbConnect()
    const company = await Company.findOne({ slug: slug.toLowerCase(), ativa: true }).lean()
    if (!company) return null
    return {
        id: String(company._id),
        slug: company.slug,
        nome: company.nome,
        cores: { primaria: company.cores?.primaria ?? "#0B57C4", secundaria: company.cores?.secundaria ?? null },
        logoKey: company.logo?.key ?? null,
        icone: company.icone ?? undefined,
        menu: company.menu ?? undefined,
        criadaPor: company.criadaPor ?? null,
    }
}

/**
 * Contexto da empresa do slug para o usuário autenticado; `null` quando o slug não existe,
 * a empresa está inativa, não há sessão ou o usuário não tem vínculo. Memoizado por requisição.
 */
export const getCompanyContext = cache(async (slug: string): Promise<CompanyContext | null> => {
    const authCtx = await getOptionalAuthContext()
    if (!authCtx) return null
    const company = await findActiveCompanyBySlug(slug)
    if (!company) return null
    return buildCompanyContext(authCtx, company)
})

/**
 * Versão para APIs: 401 sem sessão; 404 genérica para slug inexistente/inativo/sem vínculo.
 */
export async function requireCompany(slug: string): Promise<CompanyContext> {
    const authCtx = await getAuthContext()
    const company = await findActiveCompanyBySlug(slug)
    const ctx = company ? buildCompanyContext(authCtx, company) : null
    if (!ctx) throw new AuthorizationError(404)
    return ctx
}
