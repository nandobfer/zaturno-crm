import { beforeEach, describe, expect, it, vi } from 'vitest'

const { rows } = vi.hoisted(() => ({ rows: [] as Array<Record<string, unknown>> }))

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/db/models/Role', () => ({ Role: { find: () => ({ lean: async () => rows }) } }))
vi.mock('@/lib/db/models/RoleHierarchy', () => ({
  // Globais: posição pela ordem em que aparecem.
  comPosicao: async (list: Array<Record<string, unknown>>) => list.map((row, index) => ({ ...row, posicao: index })),
}))

import { getGlobalRolesByIds, getRolesByIds } from '@/lib/auth/access'
import { withCompanyRoles } from '@/lib/auth/company-roles'

const A = 'aaaaaaaaaaaaaaaaaaaaaaaa'
const B = 'bbbbbbbbbbbbbbbbbbbbbbbb'
const GLOBAL = '100000000000000000000001'
const DA_EMPRESA_A = '200000000000000000000001'
const DA_EMPRESA_B = '200000000000000000000002'

beforeEach(() => {
  rows.length = 0
  rows.push(
    { _id: GLOBAL, slug: 'gerente', nome: 'Gerente', permissoes: ['funnel.view'], escopos: ['empresa'], ativo: true, companyId: null },
    { _id: DA_EMPRESA_A, slug: 'vendedor', nome: 'Vendedor A', permissoes: ['funnel.view'], escopos: ['empresa'], ativo: true, companyId: A, posicaoHierarquia: 4 },
    { _id: DA_EMPRESA_B, slug: 'vendedor', nome: 'Vendedor B', permissoes: ['funnel.view'], escopos: ['empresa'], ativo: true, companyId: B, posicaoHierarquia: 2 },
  )
})

describe('perfis da empresa no contexto de acesso (ZC-26)', () => {
  it('perfil da empresa usa a posição da hierarquia DELA e leva a empresa dona', async () => {
    const roles = await getRolesByIds([GLOBAL, DA_EMPRESA_A])
    expect(roles.find((role) => role.id === DA_EMPRESA_A)).toMatchObject({ posicao: 4, companyId: A })
    expect(roles.find((role) => role.id === GLOBAL)).toMatchObject({ posicao: 0, companyId: null })
  })

  it('D1: um perfil da empresa nunca vale como perfil global (acesso a outras empresas)', async () => {
    expect((await getGlobalRolesByIds([GLOBAL, DA_EMPRESA_A])).map((role) => role.id)).toEqual([GLOBAL])
  })

  it('no vínculo valem os globais e os da PRÓPRIA empresa; o de outra empresa é descartado', async () => {
    const [link] = await withCompanyRoles([{ companyId: A, filiais: [], regionais: [], cargos: [GLOBAL, DA_EMPRESA_A, DA_EMPRESA_B] }])
    expect(link!.roles.map((role) => role.id)).toEqual([GLOBAL, DA_EMPRESA_A])
  })
})
