import { buildAuthContext, buildCompanyContext, type AuthUserRow, type CompanySummary } from '@/lib/auth/context'
import { getBootstrapRole, getBootstrapRolePermissions } from '@/lib/permissions/bootstrap-roles'
import { BOOTSTRAP_ROLES } from '@/lib/permissions/bootstrap-roles'

/** Ids fixos (ObjectId válidos) para os testes. */
export const IDS = {
  companyA: 'aaaaaaaaaaaaaaaaaaaaaaaa',
  companyB: 'bbbbbbbbbbbbbbbbbbbbbbbb',
  branch1: '111111111111111111111111',
  branch2: '222222222222222222222222',
  user: '999999999999999999999999',
} as const

/** Linha de cargo derivada dos cargos iniciais (mesmas permissões que o bootstrap grava). */
export function makeRoleRow(slug: string, overrides: Record<string, unknown> = {}) {
  const role = getBootstrapRole(slug)
  return {
    _id: `role-${slug}`,
    slug,
    nome: role?.nome ?? slug,
    cor: role?.cor ?? 'cinza',
    posicao: role ? BOOTSTRAP_ROLES.findIndex((r) => r.slug === slug) : Number.MAX_SAFE_INTEGER,
    ativo: true,
    escopos: role ? [...role.escopos] : [],
    permissoes: getBootstrapRolePermissions(slug),
    ...overrides,
  }
}

export function makeUser(roles: string[], empresas: AuthUserRow['empresas'] = [], overrides: Partial<AuthUserRow> = {}): AuthUserRow {
  return {
    _id: { toString: () => IDS.user },
    authId: 'auth-1',
    nome: 'Usuário Teste',
    email: 'teste@exemplo.com',
    ativo: true,
    cargos: roles.map((slug) => makeRoleRow(slug)),
    empresas,
    ...overrides,
  }
}

export const vinculo = (companyId: string, filiais: string[] = []) => ({
  companyId: { toString: () => companyId },
  filiais: filiais.map((id) => ({ toString: () => id })),
})

export function makeCompany(id: string = IDS.companyA, overrides: Partial<CompanySummary> = {}): CompanySummary {
  return { id, slug: 'acme', nome: 'Acme', cores: { primaria: '#0B57C4' }, logoKey: null, entrada: false, ...overrides }
}

export function companyCtx(roles: string[], filiais: string[] = [IDS.branch1]) {
  const auth = buildAuthContext(makeUser(roles, [vinculo(IDS.companyA, filiais)]))
  return buildCompanyContext(auth, makeCompany())!
}

/** Vendedor com "Ver o Bolsão" (`conversations.bolsao`): o de fábrica vem sem (issue #50); a empresa libera por perfil. */
export function sellerWithBolsaoCtx(filiais: string[] = [IDS.branch1]) {
  const role = makeRoleRow('vendedor', { permissoes: [...getBootstrapRolePermissions('vendedor'), 'conversations.bolsao'] })
  const auth = buildAuthContext(makeUser([], [vinculo(IDS.companyA, filiais)], { cargos: [role] }))
  return buildCompanyContext(auth, makeCompany())!
}
