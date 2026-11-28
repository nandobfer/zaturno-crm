import { ordenarPorPosicao, WILDCARD } from "@nandobfer/perfix"
import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Company } from "@/lib/db/models/Company"
import { Role } from "@/lib/db/models/Role"
import { comPosicao } from "@/lib/db/models/RoleHierarchy"
import { DomainError } from "@/lib/auth/company-route"
import { ALL_PERMISSION_KEYS } from "@/lib/permissions/catalog"
import { SCOPE_DEPENDENCIES, scopes, type ScopeName } from "@/lib/permissions/scopes"
import { ADMIN_ROLE_SLUG } from "@/lib/permissions/bootstrap-roles"

/**
 * Leitura da integração Perfix (ZC-71): escopos, perfis globais na ordem da hierarquia e os perfis de uma empresa.
 * Só leitura: definir perfis continua em Administração › Perfis e em `/<empresa>/perfis` (o atalho da tela leva lá).
 */

export interface PerfixScopeDto {
    name: ScopeName
    label: string
    description: string
    /** Escopo que este exige marcado no mesmo perfil (`filial` → `empresa`). */
    requires: ScopeName | null
}

export interface PerfixRoleDto {
    id: string
    nome: string
    slug: string
    cor: string | null
    ativo: boolean
    /** Posição na hierarquia (1 = topo). */
    posicao: number
    /** Acesso total (coringa `*`). */
    acessoTotal: boolean
    permissoes: number
    escopos: ScopeName[]
}

export interface PerfixCompanyOptionDto {
    id: string
    nome: string
    slug: string
}

export interface PerfixOverviewDto {
    permissoes: number
    escopos: PerfixScopeDto[]
    perfisGlobais: PerfixRoleDto[]
    empresas: PerfixCompanyOptionDto[]
}

interface RoleRow {
    _id: unknown
    nome: string
    slug: string
    cor?: string | null
    ativo: boolean
    permissoes?: string[]
    escopos?: string[]
    posicaoHierarquia?: number | null
}

export function perfixScopes(): PerfixScopeDto[] {
    return scopes.names.map((name) => ({ name, label: scopes.defs[name].label ?? name, description: scopes.defs[name].description ?? "", requires: SCOPE_DEPENDENCIES[name] ?? null }))
}

function toRoleDto(row: RoleRow & { posicao: number }): PerfixRoleDto {
    const permissoes = row.permissoes ?? []
    return {
        id: String(row._id),
        nome: row.nome,
        slug: row.slug,
        cor: row.cor ?? null,
        ativo: row.ativo,
        posicao: row.posicao,
        acessoTotal: permissoes.includes(WILDCARD),
        permissoes: permissoes.includes(WILDCARD) ? ALL_PERMISSION_KEYS.length : permissoes.length,
        escopos: scopes.sanitize(row.escopos ?? []),
    }
}

/** Perfis globais na ordem da hierarquia (topo primeiro). */
export async function listGlobalRolesOverview(): Promise<PerfixRoleDto[]> {
    await dbConnect()
    const rows = (await Role.find({ companyId: null }).lean()) as unknown as RoleRow[]
    return ordenarPorPosicao(await comPosicao(rows as never[])).map((row, index) => toRoleDto({ ...(row as unknown as RoleRow), posicao: index + 1 }))
}

/** Perfis de uma empresa (ZC-26), na ordem dela. Empresa inexistente: 404 genérico. */
export async function listCompanyRolesOverview(companyId: string): Promise<PerfixRoleDto[]> {
    if (!Types.ObjectId.isValid(companyId)) throw new DomainError(404, "Não encontrado", "NOT_FOUND")
    await dbConnect()
    const company = await Company.exists({ _id: companyId })
    if (!company) throw new DomainError(404, "Não encontrado", "NOT_FOUND")
    const rows = (await Role.find({ companyId }).sort({ posicaoHierarquia: 1, nome: 1 }).lean()) as unknown as RoleRow[]
    return rows.map((row, index) => toRoleDto({ ...row, posicao: index + 1 }))
}

/** Visão geral da integração: catálogo, escopos, perfis globais e as empresas do seletor. */
export async function getPerfixOverview(): Promise<PerfixOverviewDto> {
    await dbConnect()
    const [perfisGlobais, empresas] = await Promise.all([
        listGlobalRolesOverview(),
        Company.find({}, { nome: 1, slug: 1 }).sort({ nome: 1 }).lean() as unknown as Promise<Array<{ _id: unknown; nome: string; slug: string }>>,
    ])
    return {
        permissoes: ALL_PERMISSION_KEYS.length,
        escopos: perfixScopes(),
        perfisGlobais,
        empresas: empresas.map((item) => ({ id: String(item._id), nome: item.nome, slug: item.slug })),
    }
}

/** O Administrador (coringa) existe e está ativo? (teste de conexão) */
export function hasActiveAdministrator(roles: readonly PerfixRoleDto[]): boolean {
    return roles.some((role) => role.slug === ADMIN_ROLE_SLUG && role.ativo && role.acessoTotal)
}
