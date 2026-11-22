import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  find: vi.fn(),
  filter: { current: null as unknown },
  accessFind: vi.fn(),
  accessUpdate: vi.fn(),
  userUpdate: vi.fn(),
  branches: [] as Array<{ _id: string; companyId: string; nome: string }>,
  planos: null as unknown[] | null,
}))

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn(async () => undefined) }))
vi.mock('@/lib/companies/logo', () => ({ getCompanyLogoUrl: vi.fn(async () => null) }))
vi.mock('@/lib/db/models/Company', () => ({ Company: { find: mocks.find } }))
vi.mock('@/lib/db/models/CompanyAccess', () => ({ CompanyAccess: { find: mocks.accessFind, updateOne: mocks.accessUpdate } }))
vi.mock('@/lib/db/models/User', () => ({ User: { updateOne: mocks.userUpdate } }))
vi.mock('@/features/company-plan/services/company-plan-service', () => ({ loadPlansForBadges: vi.fn(async () => mocks.planos) }))
vi.mock('@/lib/db/models/Branch', () => ({ Branch: { find: () => ({ select: () => ({ lean: async () => mocks.branches }) }) } }))

import { simulatedPermissions, toRoleLike } from '@nandobfer/perfix'
import type { AuthUserRow } from '@/lib/auth/context'
import { applyViewAs, buildAuthContext, type AuthContext } from '@/lib/auth/context'
import { listUserCompanies, touchLastCompany } from '@/features/users/services/me-service'
import { grantsAllCompanies } from '@/features/users/utils/company-access'
import { IDS, makeRoleRow, makeUser, vinculo } from '../../helpers/auth'

/** Administrador simulando um usuário Vendedor vinculado só à empresa B. */
function simulatingVendedor(): AuthContext {
  const real = buildAuthContext(makeUser(['admin'], []))
  const role = toRoleLike(makeRoleRow('vendedor'))
  return applyViewAs(real, {
    tipo: 'usuario',
    marker: { tipo: 'usuario', alvoId: 'u2', alvoNome: 'Bia' },
    subjectId: 'u2',
    alvoNome: 'Bia',
    roles: [role],
    effective: simulatedPermissions(real.effective, [role]),
    links: [vinculo(IDS.companyB, [IDS.branch2])],
  })
}

const rows = [
  { _id: IDS.companyA, slug: 'acme', nome: 'Acme', cores: { primaria: '#111111' } },
  { _id: IDS.companyB, slug: 'beta', nome: 'Beta', cores: { primaria: '#222222' } },
]

beforeEach(() => {
  vi.clearAllMocks()
  mocks.find.mockImplementation((filter: unknown) => {
    mocks.filter.current = filter
    return { sort: () => ({ lean: async () => rows }) }
  })
  mocks.accessFind.mockReturnValue({ select: () => ({ lean: async () => [] }) })
  mocks.branches = []
  mocks.planos = null
})

describe('empresas do usuário (seletor e início)', () => {
  it('perfil sem restrição por empresa lista todas as ativas; filiais vêm do vínculo', async () => {
    const auth = buildAuthContext(makeUser(['admin'], [vinculo(IDS.companyB, [IDS.branch1])]))
    const companies = await listUserCompanies(auth)
    expect(mocks.filter.current).toEqual({ ativa: true })
    expect(companies.map((company) => [company.slug, company.filiais])).toEqual([
      ['acme', []],
      ['beta', [IDS.branch1]],
    ])
  })

  it('perfil restrito por empresa sem vínculo não lista nada (nem consulta)', async () => {
    const auth = buildAuthContext(makeUser(['diretoria'], []))
    expect(await listUserCompanies(auth)).toEqual([])
    expect(mocks.find).not.toHaveBeenCalled()
  })

  it('perfil restrito por empresa consulta só as vinculadas', async () => {
    const auth = buildAuthContext(makeUser(['vendedor'], [vinculo(IDS.companyA, [IDS.branch1])]))
    await listUserCompanies(auth)
    expect(mocks.filter.current).toEqual({ _id: { $in: [IDS.companyA] }, ativa: true })
  })

  it('durante a simulação lista só as empresas acessíveis ao alvo', async () => {
    await listUserCompanies(simulatingVendedor())
    expect(mocks.filter.current).toEqual({ _id: { $in: [IDS.companyB] }, ativa: true })
  })
})

describe('último acesso por empresa (tela de seleção e seletor)', () => {
  it('cada empresa traz o último acesso do usuário, ou null se nunca acessou', async () => {
    mocks.accessFind.mockReturnValue({
      select: () => ({ lean: async () => [{ companyId: IDS.companyB, ultimoAcesso: new Date('2026-10-06T13:05:00.000Z') }] }),
    })
    const auth = buildAuthContext(makeUser(['admin'], []))
    const companies = await listUserCompanies(auth)
    expect(mocks.accessFind).toHaveBeenCalledWith({ userId: IDS.user })
    expect(companies.map((company) => [company.slug, company.ultimoAcesso])).toEqual([
      ['acme', null],
      ['beta', '2026-10-06T13:05:00.000Z'],
    ])
  })

  it('entrar na empresa grava data e hora do acesso (upsert) e a última empresa no perfil', async () => {
    const auth = buildAuthContext(makeUser(['vendedor'], [vinculo(IDS.companyA)]))
    await touchLastCompany(auth, IDS.companyA)
    expect(mocks.accessUpdate).toHaveBeenCalledWith(
      { userId: IDS.user, companyId: IDS.companyA },
      { $set: { ultimoAcesso: expect.any(Date) } },
      { upsert: true },
    )
    expect(mocks.userUpdate).toHaveBeenCalledWith({ _id: IDS.user }, { $set: { ultimaEmpresaId: IDS.companyA, ultimoAcesso: expect.any(Date) } })
  })

  it('regressão #319: entrar de novo na MESMA empresa também atualiza o último acesso do perfil', async () => {
    const auth = buildAuthContext({ ...makeUser(['vendedor'], [vinculo(IDS.companyA)]), ultimaEmpresaId: IDS.companyA })
    await touchLastCompany(auth, IDS.companyA)
    expect(mocks.userUpdate).toHaveBeenCalledWith({ _id: IDS.user }, { $set: { ultimaEmpresaId: IDS.companyA, ultimoAcesso: expect.any(Date) } })
  })

  it('falha ao registrar o acesso nunca impede a entrada na empresa', async () => {
    mocks.accessUpdate.mockRejectedValueOnce(new Error('mongo fora'))
    const auth = buildAuthContext(makeUser(['vendedor'], [vinculo(IDS.companyA)]))
    await expect(touchLastCompany(auth, IDS.companyA)).resolves.toBeUndefined()
  })

  it('durante a simulação não registra acesso (nem a última empresa)', async () => {
    await touchLastCompany(simulatingVendedor(), IDS.companyB)
    expect(mocks.accessUpdate).not.toHaveBeenCalled()
    expect(mocks.userUpdate).not.toHaveBeenCalled()
  })
})

describe('grantsAllCompanies (tela de usuários)', () => {
  it('todos os perfis sem restrição por empresa → todas; um restrito ou nenhum perfil → só vinculadas', () => {
    expect(grantsAllCompanies([{ escopos: [] }, { escopos: ['carteira'] }])).toBe(true)
    expect(grantsAllCompanies([{ escopos: [] }, { escopos: ['empresa'] }])).toBe(false)
    expect(grantsAllCompanies([])).toBe(false)
  })
})

describe('identidade e alcance no hub (#189/#190)', () => {
  it('cada CRM traz descrição, ícone (prédio sem escolha), capa e o alcance da pessoa', async () => {
    mocks.find.mockImplementation(() => ({
      sort: () => ({ lean: async () => [{ ...rows[0], descricao: 'Pneus', icone: 'caminhao' }, rows[1]] }),
    }))
    mocks.branches = [
      { _id: IDS.branch1, companyId: IDS.companyB, nome: 'Londrina' },
      { _id: IDS.branch2, companyId: IDS.companyB, nome: 'Maringá' },
    ]
    const auth = buildAuthContext(makeUser(['admin'], [vinculo(IDS.companyB, [IDS.branch1])]))
    const [acme, beta] = await listUserCompanies(auth)
    expect(acme).toMatchObject({ descricao: 'Pneus', icone: 'caminhao', capa: null, alcance: 'Todas as filiais' })
    expect(beta).toMatchObject({ descricao: '', icone: 'predio' })
  })
})

describe('selo do plano no hub (ZC-12)', () => {
  const plan = (id: string, nome: string, extra: Record<string, unknown> = {}) => ({
    id, nome, publico: '', precoMensal: 0, precoAnualMensal: 0, precoAnualTotal: 0, beneficios: [], destaque: false, ativo: true, padrao: false, ...extra,
  })
  const desde = new Date('2026-11-01T03:00:00.000Z')
  const withPlans = () => {
    mocks.planos = [plan('lua', 'Lua', { padrao: true }), plan('sol', 'Sol'), plan('terra', 'Terra', { ativo: false })]
    mocks.find.mockImplementation(() => ({
      sort: () => ({
        lean: async () => [
          { ...rows[0], plano: { escolhidoId: 'sol', cobranca: 'mensal', vigenteId: 'sol', desde, descontinuado: null } },
          // Sem `plano` gravado (anterior à ZC-12): segue o padrão.
          rows[1],
        ],
      }),
    }))
  }

  it('com companies.view: o plano em vigor de cada empresa (sem plano gravado = padrão)', async () => {
    withPlans()
    const companies = await listUserCompanies(buildAuthContext(makeUser(['admin'], [])))
    expect(companies.map((company) => company.plano)).toEqual([
      { id: 'sol', nome: 'Sol', descontinuadoAte: null },
      { id: 'lua', nome: 'Lua', descontinuadoAte: null },
    ])
  })

  it('sem companies.view nem company_plan.view (Vendedor): nenhum selo', async () => {
    withPlans()
    const auth = buildAuthContext(makeUser(['vendedor'], [vinculo(IDS.companyA), vinculo(IDS.companyB)]))
    expect((await listUserCompanies(auth)).map((company) => company.plano)).toEqual([null, null])
  })

  it('perfil por empresa (ZC-17): o selo só onde o perfil do vínculo tem company_plan.view', async () => {
    withPlans()
    const empresas = [{ ...vinculo(IDS.companyA), roles: [toRoleLike(makeRoleRow('diretoria'))] }, vinculo(IDS.companyB)] as unknown as AuthUserRow['empresas']
    const auth = buildAuthContext(makeUser(['vendedor'], empresas))
    expect((await listUserCompanies(auth)).map((company) => company.plano?.nome ?? null)).toEqual(['Sol', null])
  })

  it('plano descontinuado ainda vigente: o selo traz até quando vale', async () => {
    mocks.planos = [plan('lua', 'Lua', { padrao: true })]
    const ate = new Date(Date.now() + 86_400_000)
    mocks.find.mockImplementation(() => ({
      sort: () => ({
        lean: async () => [{ ...rows[0], plano: { escolhidoId: 'sol', cobranca: 'mensal', vigenteId: 'sol', desde, descontinuado: { plano: plan('sol', 'Sol'), ate } } }],
      }),
    }))
    const [company] = await listUserCompanies(buildAuthContext(makeUser(['admin'], [])))
    expect(company!.plano).toEqual({ id: 'sol', nome: 'Sol', descontinuadoAte: ate.toISOString() })
  })

  it('planos indisponíveis: o hub segue sem selo e sem erro', async () => {
    mocks.planos = null
    const companies = await listUserCompanies(buildAuthContext(makeUser(['admin'], [])))
    expect(companies.map((company) => company.plano)).toEqual([null, null])
  })
})
