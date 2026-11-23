/**
 * Montagem PURA dos contextos de autorização (sem sessão/Mongo) — ponto de entrada dos testes. A única
 * leitura é a das coberturas temporárias de quem tem a carteira restrita (`coverage-scope.ts`), que
 * não consulta nada sem conexão com o banco.
 *
 * Ordem no servidor: autenticação (401) → acesso à empresa (404 genérica) → permissão (403)
 * → escopos de dados.
 *
 * "Visualizar como": `applyViewAs` troca permissões, escopos e empresas pelo alvo da simulação,
 * sempre em INTERSEÇÃO com o acesso real (nunca amplia). Dados pessoais (`user`, `userId`,
 * `authId`) continuam sendo os de quem está logado: autoria, auditoria e notificações.
 */

import {
    expandPermissions,
    hasAllPermissions,
    intersectPermissions,
    hasAnyPermission,
    hasPermission,
    intersectAccess,
    intersectScopeResults,
    resolveScope,
    restrictedScopes,
    toRoleLike,
    WILDCARD,
    type AccessSet,
    type EffectivePermissions,
    type RoleLike,
    type RoleRowLike,
    type ScopeResult,
    type ViewAsMarker,
} from "@nandobfer/perfix"
import { Types } from "mongoose"
import { catalog, type PermissionKey, type StoredPermission } from "@/lib/permissions/catalog"
import { scopeResolvers, scopes, type ScopeName } from "@/lib/permissions/scopes"
import { scopeToMongoFilter, type ScopeFieldMap } from "@/lib/permissions/scope-query"
import { coveredTitularIds } from "./coverage-scope"

type IdLike = { toString(): string }

/** Vínculo do usuário com uma empresa (filiais já expandidas das regionais). */
export interface CompanyLinkRow {
    companyId: IdLike
    filiais?: IdLike[]
    /**
     * Perfis NESTA empresa já carregados (ZC-17). Com algum perfil ativo, eles substituem os perfis
     * globais dentro da empresa; vazio/ausente = valem os globais.
     */
    roles?: readonly RoleLike[]
}

/**
 * Usuário montado pelo servidor: PERFIL do Mongo + cargos carregados + vínculos da atribuição
 * (`users.atribuicao`).
 */
export interface AuthUserRow {
    _id: IdLike
    authId: string
    nome?: string
    email?: string
    ativo?: boolean
    cargos?: RoleRowLike[]
    empresas?: CompanyLinkRow[]
    ultimaEmpresaId?: string | null
    /** Chave S3 da foto do perfil (vazia = iniciais). */
    fotoKey?: string
    /** Celular (E.164 só com dígitos). */
    telefone?: string
    /** Versão dos termos de uso que a pessoa aceitou por último (ZC-9); `null`/ausente = nenhuma. */
    aceiteTermosVersao?: number | null
    /** Falta criar a própria empresa (primeiro login com Google, ZC-11). */
    empresaPendente?: boolean
}

/** Simulação ativa ("visualizar como"), já validada no servidor. */
export interface ViewAsInfo {
    tipo: "cargo" | "usuario"
    /** Marcador de auditoria/log (tipo, alvo e filial). */
    marker: ViewAsMarker & { filialNome?: string }
    alvoNome: string
    /** Filial escolhida ao simular cargo que restringe `filial` (pode ser de outra empresa). */
    filial: { id: string; nome: string; companyId: string } | null
    /** O cargo simulado restringe `filial` (o simulador escolhe a filial por empresa). */
    restringeFilial: boolean
}

export interface AuthContext {
    /** Perfil de QUEM ESTÁ LOGADO (dados pessoais nunca são simulados). */
    user: AuthUserRow
    /** Usuário real: autoria, responsável padrão, auditoria, notificações. */
    userId: string
    authId: string
    /**
     * Dono dos "itens próprios": o alvo ao simular usuário; nos demais casos, o próprio usuário.
     * Usado pelo escopo `carteira` e pelos blocos "Meu dia"/"Meus resultados".
     */
    subjectId: string
    /** Cargos ATIVOS efetivos (simulados durante a simulação), com posição aplicada. */
    roles: RoleLike[]
    effective: ReadonlySet<StoredPermission | string>
    isAdministrator: boolean
    can(key: PermissionKey): boolean
    canAny(keys: readonly PermissionKey[]): boolean
    canAll(keys: readonly PermissionKey[]): boolean
    /** Vínculos efetivos com empresas (do alvo ao simular usuário). */
    companyLinks: CompanyLinkRow[]
    /** Ids das empresas vinculadas (efetivas). */
    companyIds: string[]
    /**
     * `linked`: só as empresas vinculadas (algum cargo ativo restringe o escopo `empresa`, ou o
     * usuário não tem cargo ativo). `all`: todas as empresas ativas, sem precisar de vínculo.
     */
    companyAccess: CompanyAccess
    /** Simulação ativa, ou `null`. */
    viewAs: ViewAsInfo | null
    /** Contexto REAL de quem simula (só existe durante a simulação). */
    real: AuthContext | null
}

export type CompanyAccess = "linked" | "all"

/**
 * Restrição vence (`restrictive`): basta um cargo ativo restringir `empresa` para o usuário
 * ficar só com as vinculadas. Sem cargo ativo não há acesso amplo (fail-closed).
 */
export function resolveCompanyAccess(roles: readonly RoleLike[]): CompanyAccess {
    if (roles.length === 0) return "linked"
    return restrictedScopes(scopes, roles).includes("empresa") ? "linked" : "all"
}

const idsOf = (links: readonly CompanyLinkRow[]) => links.map((link) => link.companyId.toString())

function permissionHelpers(effective: EffectivePermissions) {
    return {
        effective,
        isAdministrator: effective.has(WILDCARD),
        can: (key: PermissionKey) => hasPermission(effective, key),
        canAny: (keys: readonly PermissionKey[]) => hasAnyPermission(effective, keys),
        canAll: (keys: readonly PermissionKey[]) => hasAllPermissions(effective, keys),
    }
}

export function buildAuthContext(user: AuthUserRow): AuthContext {
    const roles = (user.cargos ?? []).map(toRoleLike).filter((role) => role.ativo !== false)
    const companyLinks = user.empresas ?? []
    const userId = user._id.toString()
    return {
        user,
        userId,
        authId: user.authId,
        subjectId: userId,
        roles,
        ...permissionHelpers(expandPermissions(roles)),
        companyLinks,
        companyIds: idsOf(companyLinks),
        companyAccess: resolveCompanyAccess(roles),
        viewAs: null,
        real: null,
    }
}

/**
 * Contexto de OUTRO usuário (sem simulação), para decisões do sistema sobre ele — ex.: o vendedor
 * da carteira pode receber esta conversa? Mesmas regras de permissão, empresa e escopos das telas.
 */
export function buildSubjectAuthContext(subject: { id: string; authId?: string; nome?: string; roles: readonly RoleLike[]; links: readonly CompanyLinkRow[] }): AuthContext {
    const roles = subject.roles.filter((role) => role.ativo !== false)
    const companyLinks = [...subject.links]
    return {
        user: { _id: subject.id, authId: subject.authId ?? "", nome: subject.nome, ativo: true, empresas: companyLinks },
        userId: subject.id,
        authId: subject.authId ?? "",
        subjectId: subject.id,
        roles,
        ...permissionHelpers(expandPermissions(roles)),
        companyLinks,
        companyIds: idsOf(companyLinks),
        companyAccess: resolveCompanyAccess(roles),
        viewAs: null,
        real: null,
    }
}

/** Simulação já validada (ver `src/lib/auth/view-as.ts`). */
export interface ViewAsApplied {
    tipo: "cargo" | "usuario"
    marker: ViewAsMarker
    /** Alvo: id do usuário simulado; ao simular cargo, o próprio usuário real. */
    subjectId: string
    alvoNome: string
    /** Cargos ativos do sujeito simulado. */
    roles: RoleLike[]
    /** Permissões já intersectadas com as reais. */
    effective: EffectivePermissions
    /** Vínculos do alvo (simular usuário). Ao simular cargo, valem os do usuário real. */
    links?: CompanyLinkRow[]
    filial?: { id: string; nome: string; companyId: string } | null
}

function accessSetOf(access: CompanyAccess, links: readonly CompanyLinkRow[]): AccessSet {
    return access === "all" ? { kind: "all" } : { kind: "values", values: idsOf(links) }
}

/**
 * Contexto efetivo da simulação: interseção entre o acesso real e o do alvo em permissões,
 * empresas e (em `buildCompanyContext`) escopos.
 */
export function applyViewAs(real: AuthContext, applied: ViewAsApplied): AuthContext {
    const roles = applied.roles.filter((role) => role.ativo !== false)
    const subjectLinks = applied.tipo === "usuario" ? (applied.links ?? []) : real.companyLinks
    const access = intersectAccess(
        accessSetOf(real.companyAccess, real.companyLinks),
        accessSetOf(resolveCompanyAccess(roles), subjectLinks),
    )
    const companyLinks = access.kind === "all"
        ? subjectLinks
        : access.values.map((companyId) => subjectLinks.find((link) => link.companyId.toString() === companyId) ?? { companyId: { toString: () => companyId } })
    const restringeFilial = applied.tipo === "cargo" && restrictedScopes(scopes, roles).includes("filial")
    const filial = applied.filial ?? null

    return {
        ...real,
        subjectId: applied.subjectId,
        roles,
        ...permissionHelpers(applied.effective),
        companyLinks,
        companyIds: idsOf(companyLinks),
        companyAccess: access.kind === "all" ? "all" : "linked",
        viewAs: {
            tipo: applied.tipo,
            marker: filial ? { ...applied.marker, filialNome: filial.nome } : applied.marker,
            alvoNome: applied.alvoNome,
            filial,
            restringeFilial,
        },
        real,
    }
}

export interface CompanySummary {
    id: string
    slug: string
    nome: string
    cores: { primaria: string; secundaria?: string | null }
    logoKey: string | null
    /** Identidade (#189): ícone do selo sem logo e fundo do menu no tema Padrão. */
    icone?: string
    menu?: string
    /** Quem criou a empresa no autocadastro (ZC-23, D24); `null`/ausente quando criada pela administração. */
    criadaPor?: string | null
}

/** Permissões do plano que quem criou a empresa no autocadastro sempre tem nela (D24). */
export const PLAN_OWNER_KEYS = ["company_plan.view", "company_plan.manage"] as const satisfies readonly PermissionKey[]

/**
 * D24 (ZC-23): quem criou a empresa no autocadastro sempre vê e gerencia o plano DELA, mesmo que o perfil não
 * permita. Vale só dentro daquela empresa. Na simulação ("visualizar como"), a concessão nunca amplia o acesso
 * real: só entra a chave que o contexto real também tem nesta empresa.
 */
export function withPlanOwnerGrant(auth: AuthContext, company: Pick<CompanySummary, "criadaPor">, real?: AuthContext | null): AuthContext {
    if (!company.criadaPor || company.criadaPor !== auth.subjectId) return auth
    const missing = PLAN_OWNER_KEYS.filter((key) => !auth.can(key) && (!real || real.can(key)))
    if (missing.length === 0) return auth
    const effective = new Set(auth.effective)
    for (const key of missing) effective.add(key)
    return { ...auth, ...permissionHelpers(effective as EffectivePermissions) }
}

export interface CompanyContext {
    auth: AuthContext
    company: CompanySummary
    companyId: string
    /** Filiais do vínculo do usuário nesta empresa (ou a filial simulada). */
    filialIds: string[]
    can(key: PermissionKey): boolean
    /** Escopo de dados do recurso cuja folha de visualização é `viewKey`. */
    scope(viewKey: PermissionKey): Promise<ScopeResult<ScopeName>>
    /** Filtro Mongo = `{ companyId }` + escopo traduzido pelos campos do recurso. */
    scopedFilter(viewKey: PermissionKey, fields: ScopeFieldMap): Promise<Record<string, unknown>>
}

/** Filiais efetivas na empresa: a filial simulada (só se for desta empresa) ou as do vínculo. */
function filialIdsFor(auth: AuthContext, companyId: string, vinculo: CompanyLinkRow | undefined): string[] {
    if (auth.viewAs?.restringeFilial) {
        const filial = auth.viewAs.filial
        return filial && filial.companyId === companyId ? [filial.id] : []
    }
    return (vinculo?.filiais ?? []).map((id) => id.toString())
}

/** Perfis ativos do vínculo com a empresa (ZC-17); vazio = valem os perfis globais. */
export function linkRolesOf(link: CompanyLinkRow | undefined): RoleLike[] {
    return (link?.roles ?? []).filter((role) => role.ativo !== false)
}

/**
 * Perfis EFETIVOS dentro de uma empresa: os do vínculo, quando houver, SUBSTITUEM os globais (ZC-17).
 * Ao simular um perfil ("visualizar como" cargo), vale o perfil simulado.
 */
export function companyRolesOf(auth: AuthContext, link: CompanyLinkRow | undefined): RoleLike[] {
    if (auth.viewAs?.tipo === "cargo") return auth.roles
    const linkRoles = linkRolesOf(link)
    return linkRoles.length > 0 ? linkRoles : auth.roles
}

/**
 * Contexto de autorização DENTRO da empresa: troca perfis e permissões pelos da empresa (ZC-17). Empresas,
 * vínculos, simulação e dados pessoais continuam os globais. Na simulação, as permissões ficam em
 * INTERSEÇÃO com as reais nesta empresa (`realEffective`), nunca ampliando o acesso.
 */
export function companyScopedAuth(auth: AuthContext, link: CompanyLinkRow | undefined, realEffective?: EffectivePermissions): AuthContext {
    const roles = companyRolesOf(auth, link)
    const replaced = roles !== auth.roles
    if (!replaced && !realEffective) return auth
    const own = replaced || auth.viewAs ? expandPermissions(roles) : auth.effective
    const effective = realEffective ? intersectPermissions(realEffective, own) : own
    return { ...auth, roles, ...permissionHelpers(effective) }
}

/**
 * Monta o contexto da empresa se o usuário tiver vínculo — ou, sem vínculo, se nenhum cargo
 * restringir o escopo `empresa` (acesso a todas; filiais = nenhuma). Senão `null` (→ 404).
 * A empresa já deve ter sido carregada ativa pelo slug.
 */
export function buildCompanyContext(globalAuth: AuthContext, company: CompanySummary): CompanyContext | null {
    const vinculo = globalAuth.companyLinks.find((item) => item.companyId.toString() === company.id)
    if (!vinculo && globalAuth.companyAccess !== "all") return null

    const realCtx = globalAuth.real ? buildCompanyContext(globalAuth.real, company) : null
    if (globalAuth.real && !realCtx) return null

    const auth = withPlanOwnerGrant(companyScopedAuth(globalAuth, vinculo, realCtx?.auth.effective), company, realCtx?.auth)
    const filialIds = filialIdsFor(auth, company.id, vinculo)
    // Cobertura temporária (issue #88): só importa para quem tem a carteira restrita.
    const restrictsPortfolio = restrictedScopes(scopes, auth.roles).includes("carteira")
    let coverage: Promise<string[]> | null = null
    const coveredTitulars = () => (coverage ??= restrictsPortfolio ? coveredTitularIds(company.id, auth.subjectId) : Promise.resolve([]))

    const scope = async (viewKey: PermissionKey): Promise<ScopeResult<ScopeName>> => {
        const coberturaTitularIds = await coveredTitulars()
        const own = await resolveScope({
            catalog,
            registry: scopes,
            resolvers: scopeResolvers,
            roles: auth.roles,
            effective: auth.effective,
            viewKey,
            ctx: { userId: auth.subjectId, companyIds: auth.companyIds, filialIds, coberturaTitularIds },
        })
        return realCtx ? intersectScopeResults(await realCtx.scope(viewKey), own) : own
    }

    return {
        auth,
        company,
        companyId: company.id,
        filialIds,
        can: auth.can,
        scope,
        async scopedFilter(viewKey, fields) {
            const result = await scope(viewKey)
            // `companyId` como ObjectId: `find`/`countDocuments` converteriam a string, mas
            // `Model.aggregate()` não converte e um `$match` com string não casaria nenhum documento.
            return { companyId: new Types.ObjectId(company.id), ...scopeToMongoFilter(result, fields) }
        },
    }
}
