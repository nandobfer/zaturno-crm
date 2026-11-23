import { vi } from 'vitest'
import { catalog } from '@/lib/permissions/catalog'
import { stripCompanyForbiddenKeys } from '@/lib/permissions/company-role-tree'
import { scopes } from '@/lib/permissions/scopes'
import { getBootstrapRolePermissions } from '@/lib/permissions/bootstrap-roles'
import { createFakeCollection } from './fake-mongo'

/**
 * Ambiente dos testes dos perfis da empresa (ZC-26): coleções falsas de perfis, empresas e usuários, a hierarquia
 * global e as atribuições — usado pelos `vi.mock` dos testes de nascimento, sincronização e serviço.
 */

type Assignment = { roles: string[]; extra: { empresas: Array<{ companyId: string; filiais: string[]; regionais: string[]; cargos?: string[] }> } }

const Role = createFakeCollection({
  unique: [['companyId', 'slug']],
  // O `pre("validate")` do modelo real.
  normalize: (row) => {
    const daEmpresa = Boolean(row.companyId)
    const permissoes = (row.permissoes as string[] | undefined) ?? []
    row.permissoes = catalog.normalizePermissionDependencies(daEmpresa ? stripCompanyForbiddenKeys(permissoes) : permissoes)
    const escopos = (row.escopos as string[] | undefined) ?? []
    row.escopos = scopes.sanitize(daEmpresa ? ['empresa', ...escopos] : escopos)
    row.ativo = row.ativo !== false
    row.companyId = row.companyId ?? null
  },
})
const Company = createFakeCollection()
const User = createFakeCollection()

export const env = {
  Role,
  Company,
  User,
  /** Ordem da hierarquia global (ids do topo ao pé). */
  hierarchy: [] as string[],
  assignments: new Map<string, Assignment>(),
  setAssignment: vi.fn(async (authId: string, assignment: Assignment) => void env.assignments.set(authId, structuredClone(assignment))),
  recordAudit: vi.fn(async () => undefined),
  publish: vi.fn(async () => undefined),
  reset() {
    Role.reset()
    Company.reset()
    User.reset()
    env.hierarchy = []
    env.assignments.clear()
    env.setAssignment.mockClear()
    env.recordAudit.mockClear()
    env.publish.mockClear()
  },
}

export const comPosicao = async (rows: Array<Record<string, unknown>>) => {
  const missing = rows.filter((row) => !env.hierarchy.includes(String(row._id)))
  return rows.map((row) => {
    const index = env.hierarchy.indexOf(String(row._id))
    return { ...row, posicao: index >= 0 ? index : env.hierarchy.length + missing.indexOf(row) }
  })
}

/** Perfis globais com as permissões de fábrica, na ordem da hierarquia. */
export function seedGlobalRoles(slugs: string[] = ['admin', 'diretoria', 'gerente', 'supervisor', 'vendedor']) {
  const escopos: Record<string, string[]> = { admin: [], diretoria: ['empresa'], gerente: ['empresa', 'filial'], supervisor: ['empresa', 'filial'], vendedor: ['empresa', 'filial', 'carteira'] }
  const rows = Role.seed(
    ...slugs.map((slug) => ({ slug, nome: slug[0]!.toUpperCase() + slug.slice(1), cor: 'cinza', descricao: '', permissoes: getBootstrapRolePermissions(slug), escopos: escopos[slug] ?? ['empresa'], ativo: true, companyId: null })),
  )
  env.hierarchy = rows.map((row) => row._id)
  return Object.fromEntries(rows.map((row) => [row.slug as string, row._id])) as Record<string, string>
}

export const accountAdminMock = () => ({
  getAssignment: async (authId: string) => structuredClone(env.assignments.get(authId) ?? { roles: [], extra: { empresas: [] } }),
  listAssignments: async () => new Map([...env.assignments].map(([key, value]) => [key, structuredClone(value)])),
  setAssignment: env.setAssignment,
})
