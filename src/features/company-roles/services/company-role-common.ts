import { rolePosition, toRoleLike, WILDCARD, type RoleLike } from "@nandobfer/perfix"
import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Role } from "@/lib/db/models/Role"
import { comPosicao } from "@/lib/db/models/RoleHierarchy"
import { User } from "@/lib/db/models/User"
import { companyLinksOf } from "@/lib/auth/assignment"
import { withCompanyRoles } from "@/lib/auth/company-roles"
import type { CrmRoleLike } from "@/lib/auth/access"
import { ADMIN_ROLE_SLUG } from "@/lib/permissions/bootstrap-roles"
import { stripCompanyForbiddenKeys } from "@/lib/permissions/company-role-tree"
import { scopes } from "@/lib/permissions/scopes"
import { publishCompanyEvent } from "@/lib/pusher/channels"
import { loggerFor } from "@/lib/logger"
import { getAssignment } from "@/features/users/services/account-admin"
import { COMPANY_ROLES_EVENT } from "../constants"

/** Autor das gravações que o SISTEMA faz nos perfis da empresa (nascimento e sincronização). */
export const COMPANY_ROLES_SYSTEM_USER = "system-company-roles"

/** Documento cru de um perfil GLOBAL, já com a posição da hierarquia. */
export interface GlobalRoleRow {
    _id: Types.ObjectId
    slug: string
    nome: string
    descricao?: string
    cor?: string
    permissoes: string[]
    escopos?: string[]
    ativo: boolean
    posicao: number
}

/** Documento cru de um perfil da EMPRESA, com a posição da hierarquia dela. */
interface CompanyOwnerRoleDoc {
    _id: Types.ObjectId
    slug: string
    nome: string
    descricao?: string
    cor?: string
    permissoes: string[]
    escopos?: string[]
    ativo: boolean
    posicaoHierarquia?: number | null
}

/**
 * Perfil de REFERÊNCIA do dono: pode ser um perfil GLOBAL (Administração) ou um perfil DESTA empresa. A posição já vem
 * normalizada — hierarchy global para o global, `posicaoHierarquia` para o da empresa — para comparar com os perfis dela.
 */
export interface OwnerRoleRow {
    _id: Types.ObjectId
    slug: string
    nome: string
    descricao?: string
    cor?: string
    permissoes: string[]
    escopos?: string[]
    ativo: boolean
    posicao: number
}

/** Perfis GLOBAIS com a posição da hierarquia (`role_hierarchy`). */
export async function loadGlobalRoleRows(): Promise<GlobalRoleRow[]> {
    await dbConnect()
    const rows = (await Role.find({ companyId: null }).lean()) as unknown as Array<Omit<GlobalRoleRow, "posicao">>
    return (await comPosicao(rows as unknown as Array<Record<string, unknown>>)) as unknown as GlobalRoleRow[]
}

export const roleLikeOfRow = (row: GlobalRoleRow): RoleLike => toRoleLike(row as unknown as Parameters<typeof toRoleLike>[0])

/** Mais alto primeiro (o coringa no topo). */
function highest(rows: readonly GlobalRoleRow[]): GlobalRoleRow | null {
    return [...rows].filter((row) => row.ativo !== false).sort((a, b) => rolePosition(roleLikeOfRow(a)) - rolePosition(roleLikeOfRow(b)))[0] ?? null
}

/** Mais alto primeiro entre os perfis da empresa (a posição já veio de `posicaoHierarquia`). */
function highestScoped(rows: readonly CrmRoleLike[]): CrmRoleLike | null {
    return [...rows].filter((row) => row.ativo !== false).sort((a, b) => rolePosition(a) - rolePosition(b))[0] ?? null
}

const ownerRowOfGlobal = (row: GlobalRoleRow): OwnerRoleRow => ({
    _id: row._id,
    slug: row.slug,
    nome: row.nome,
    descricao: row.descricao,
    cor: row.cor,
    permissoes: [...row.permissoes],
    escopos: row.escopos ? [...row.escopos] : undefined,
    ativo: row.ativo !== false,
    posicao: row.posicao,
})

const ownerRowOfCompany = (row: CompanyOwnerRoleDoc): OwnerRoleRow => ({
    _id: row._id,
    slug: row.slug,
    nome: row.nome,
    descricao: row.descricao,
    cor: row.cor,
    permissoes: [...row.permissoes],
    escopos: row.escopos ? [...row.escopos] : undefined,
    ativo: row.ativo !== false,
    posicao: row.posicaoHierarquia ?? Number.POSITIVE_INFINITY,
})

/**
 * Perfil de REFERÊNCIA do dono (D3): o perfil ativo mais alto que quem criou a empresa (`criadaPor`) tem DENTRO dela —
 * os perfis da empresa no vínculo (`users.atribuicao.extra.empresas[].cargos`, carregados por `withCompanyRoles`, que já
 * descarta inativo e perfil de outra empresa). Sem perfil da empresa no vínculo, o global ativo mais alto dele; sem
 * `criadaPor` (empresa da Administração) ou sem perfil ativo, o perfil padrão do sistema — o Administrador (`*` de
 * `BOOTSTRAP_ROLES`), o mais alto da hierarquia.
 */
export async function resolveOwnerRoleRow(
    company: { companyId: string; criadaPor?: string | null },
    globals: readonly GlobalRoleRow[],
): Promise<OwnerRoleRow | null> {
    const companyId = String(company.companyId)
    if (company.criadaPor && Types.ObjectId.isValid(company.criadaPor)) {
        const profile = (await User.findById(company.criadaPor).select("authId").lean()) as { authId?: string } | null
        if (profile?.authId) {
            const assignment = await getAssignment(profile.authId)
            const link = companyLinksOf(assignment).find((item) => item.companyId === companyId)
            // Perfil do dono DENTRO da empresa: a mesma regra do vínculo (ZC-17), nunca o global quando há perfil dela.
            const [scoped] = await withCompanyRoles([{ companyId, filiais: [], regionais: [], cargos: link?.cargos ?? [] }])
            const localTop = highestScoped((scoped?.roles ?? []).filter((role) => role.companyId === companyId))
            if (localTop) {
                // `withCompanyRoles` já garantiu ativo e da empresa; a leitura do documento completa o que o DTO usa.
                const doc = (await Role.findOne({ _id: localTop.id, companyId }).lean()) as unknown as CompanyOwnerRoleDoc | null
                if (doc) return ownerRowOfCompany(doc)
            }
            const ids = new Set(assignment.roles)
            const globalTop = highest(globals.filter((row) => ids.has(String(row._id))))
            if (globalTop) return ownerRowOfGlobal(globalTop)
        }
    }
    const coringas = globals.filter((row) => row.permissoes.includes(WILDCARD))
    const padrao = coringas.find((row) => row.slug === ADMIN_ROLE_SLUG) ?? coringas[0] ?? null
    return padrao ? ownerRowOfGlobal(padrao) : null
}

/** Teto do nascimento: só os perfis ESTRITAMENTE abaixo dele entram na empresa. Sem dono resolvido, nenhum teto. */
export function ceilingOf(owner: OwnerRoleRow | null): number {
    return owner ? rolePosition(toRoleLike(owner)) : Number.NEGATIVE_INFINITY
}

/**
 * O perfil entra na leitura da empresa? Só os ESTRITAMENTE abaixo do perfil de referência do dono; o próprio perfil do
 * dono nunca duplica (ele é renderizado uma vez, como “Do dono”). Perfil no mesmo nível ou acima fica fora da lista, do
 * detalhe e das opções de Usuários.
 */
export function isBelowOwner(role: RoleLike, owner: OwnerRoleRow | null): boolean {
    if (!owner) return true
    return role.id !== String(owner._id) && rolePosition(role) > ceilingOf(owner)
}

/** O global entra (ou entraria) na empresa: abaixo do teto, sem coringa e fora dos ignorados. */
export function isCloneCandidate(row: GlobalRoleRow, teto: number, ignorados: ReadonlySet<string>): boolean {
    if (row.permissoes.includes(WILDCARD) || ignorados.has(String(row._id))) return false
    return rolePosition(roleLikeOfRow(row)) > teto
}

/** Conteúdo copiado do global para o clone (nascimento, sincronização e "Restaurar do global"). */
export function cloneContentOf(global: Pick<GlobalRoleRow, "nome" | "descricao" | "cor" | "permissoes" | "escopos" | "ativo">) {
    return {
        nome: global.nome,
        descricao: global.descricao ?? "",
        cor: global.cor ?? "cinza",
        permissoes: stripCompanyForbiddenKeys(global.permissoes ?? []),
        escopos: scopes.sanitize(["empresa", ...(global.escopos ?? [])]),
        ativo: global.ativo !== false,
    }
}

export type CloneContent = ReturnType<typeof cloneContentOf>

const SLUG_MAX = 60

/**
 * Slug do clone na empresa: o do global quando está livre; se a empresa já tem um perfil próprio com esse slug (o
 * slug é imutável e único por `{ companyId, slug }`), ganha o sufixo `-global` (`-global-2`, ...). Assim o global
 * criado depois de um perfil homônimo da empresa ainda vira clone, em vez de colidir para sempre.
 */
export function freeCloneSlug(slug: string, taken: ReadonlySet<string>): string {
    if (!taken.has(slug)) return slug
    for (let n = 1; ; n += 1) {
        const suffix = n === 1 ? "-global" : `-global-${n}`
        const candidate = `${slug.slice(0, SLUG_MAX - suffix.length)}${suffix}`
        if (!taken.has(candidate)) return candidate
    }
}

/** Slugs já usados pelos perfis da empresa. */
export async function companySlugs(companyId: Types.ObjectId | string): Promise<Set<string>> {
    const rows = (await Role.find({ companyId }).select("slug").lean()) as unknown as Array<{ slug: string }>
    return new Set(rows.map((row) => row.slug))
}

/** Erro de chave única do Mongo (E11000). */
export const isDuplicateKeyError = (error: unknown): boolean => Boolean(error && typeof error === "object" && "code" in error && (error as { code?: unknown }).code === 11000)

interface RoleContentLike {
    nome?: string
    descricao?: string | null
    cor?: string | null
    permissoes?: readonly string[]
    escopos?: readonly string[]
    ativo?: boolean
}

export const contentSnapshot = (role: RoleContentLike) => ({
    nome: role.nome,
    descricao: role.descricao ?? "",
    cor: role.cor,
    permissoes: [...(role.permissoes ?? [])],
    escopos: [...(role.escopos ?? [])],
    ativo: role.ativo,
})

/** Avisa as telas abertas da empresa (payload mínimo). Falha de envio só vai para o log. */
export async function notifyCompanyRolesChanged(companyId: string, roleId: string | null): Promise<void> {
    try {
        await publishCompanyEvent({ companyId, filialId: null, event: COMPANY_ROLES_EVENT, payload: { roleId } })
    } catch (err) {
        loggerFor({ companyId }).warn({ err, roleId }, "[company-roles] Falha ao avisar a mudança em tempo real")
    }
}
