import { beforeEach, describe, expect, it, vi } from 'vitest'
import { planLimitsMock } from '../../helpers/plan-limits'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({
  listBranches: vi.fn(),
  createBranch: vi.fn(),
  updateBranch: vi.fn(),
  assertCompany: vi.fn(),
  listRegions: vi.fn(),
  createRegion: vi.fn(),
  updateRegion: vi.fn(),
  recordAudit: vi.fn(),
  getAuthContext: vi.fn(),
}))

vi.mock('@/features/company-plan/services/plan-limits', () => planLimitsMock())
vi.mock('@/features/companies/services/branch-service', () => ({
  listBranches: mocks.listBranches,
  createBranch: mocks.createBranch,
  updateBranch: mocks.updateBranch,
  assertCompany: mocks.assertCompany,
}))
vi.mock('@/features/companies/services/region-service', () => ({ listRegions: mocks.listRegions, createRegion: mocks.createRegion, updateRegion: mocks.updateRegion }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/lib/auth/server', () => ({ getAuthContext: mocks.getAuthContext }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ info: vi.fn() }) }))

import { applyBranchImport, planBranchImport } from '@/features/companies/services/branch-import'
import { DomainError } from '@/lib/auth/company-route'
import { assertCanAdd, PlanLimitError } from '@/features/company-plan/services/plan-limits'
import { POST as validateRoute } from '@/app/api/companies/[id]/branches/import/validate/route'
import { POST as importRoute } from '@/app/api/companies/[id]/branches/import/route'

const COMPANY = 'aaaaaaaaaaaaaaaaaaaaaaaa'
const ACTOR = { userId: 'u1', authId: 'c1' }
const row = (codigo: string, extra: Record<string, string> = {}) => ({ codigo, nome: `Filial ${codigo}`, cidade: 'Cidade', uf: 'PR', regional: '33', ...extra })
const auth = (keys: string[]) => ({ userId: 'u1', authId: 'c1', can: (key: string) => keys.includes(key), canAny: () => true, isAdministrator: false })
const request = (path: string, rows: unknown[]) => new NextRequest(`http://localhost/api/companies/${COMPANY}/branches/import${path}`, { method: 'POST', body: JSON.stringify({ arquivoNome: 'filiais.xlsx', rows }) })
const params = { params: Promise.resolve({ id: COMPANY }) }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.assertCompany.mockResolvedValue(undefined)
  mocks.listBranches.mockResolvedValue([
    { id: 'b-old', codigo: 'CAMBE', ativa: false },
    { id: 'b-tol', codigo: 'TOLEDO', ativa: true },
  ])
  mocks.listRegions.mockResolvedValue([{ id: 'r-norte', codigo: 'NORTE', ativa: false }])
  mocks.createRegion.mockImplementation(async (_c: string, input: { codigo: string }) => ({ id: `r-${input.codigo}`, codigo: input.codigo }))
  mocks.createBranch.mockImplementation(async (_c: string, input: { codigo: string }) => ({ id: `b-${input.codigo}`, codigo: input.codigo }))
  mocks.updateBranch.mockImplementation(async (_c: string, id: string) => ({ id, codigo: 'CAMBE' }))
})

describe('importação de filiais por planilha', () => {
  it('classifica cada linha: nova, atualização (pelo código) e erro com motivo', async () => {
    const items = await planBranchImport(COMPANY, [
      row('cascavel'),
      row('CAMBE'),
      row('CASCAVEL'),
      row('V', { uf: 'XX' }),
      row('U', { regional: 'norte' }),
      row('TOLEDO'),
    ])

    expect(items.map((i) => [i.codigo, i.acao])).toEqual([
      ['CASCAVEL', 'nova'],
      ['CAMBE', 'atualizacao'],
      ['CASCAVEL', 'erro'],
      ['V', 'erro'],
      ['U', 'erro'],
      ['TOLEDO', 'atualizacao'],
    ])
    expect(items.slice(2, 5).map((i) => i.motivo)).toEqual(['Código repetido na planilha', expect.stringContaining('uf:'), 'A regional NORTE está inativa'])
  })

  it('grava só as válidas: cria a regional uma vez e cria ou atualiza pelo código', async () => {
    const items = await planBranchImport(COMPANY, [row('CASCAVEL'), row('CAMBE'), row('X', { uf: 'XX' })])

    const result = await applyBranchImport(COMPANY, items, ACTOR)

    expect(result).toEqual({ criadas: 1, atualizadas: 1, regionaisCriadas: 1, regionaisRenomeadas: 0, erros: [] })
    expect(mocks.createRegion).toHaveBeenCalledTimes(1)
    expect(mocks.createRegion.mock.calls[0][1]).toEqual({ codigo: '33', nome: 'Regional 33', ativa: true })
    expect(mocks.createBranch.mock.calls[0][1]).toMatchObject({ codigo: 'CASCAVEL', regionalId: 'r-33', ativa: true })
    expect(mocks.updateBranch.mock.calls[0][1]).toBe('b-old')
  })

  it('reimportar não reativa filial inativada nem tira a regional quando a coluna vem vazia', async () => {
    const items = await planBranchImport(COMPANY, [row('CAMBE', { regional: '' })])

    await applyBranchImport(COMPANY, items, ACTOR)

    const update = mocks.updateBranch.mock.calls[0][2]
    expect(update).toEqual({ codigo: 'CAMBE', nome: 'Filial CAMBE', cidade: 'Cidade', uf: 'PR' })
  })

  it('endereço e coordenadas ("lat, lng" ou link do Google Maps); coordenada inválida vira erro; vazios não mexem na atualização', async () => {
    const items = await planBranchImport(COMPANY, [
      row('A', { endereco: 'Av. Brasil, 1000', coordenadas: '-24.9555, -53.4552' }),
      row('B', { coordenadas: 'https://www.google.com/maps/place/X/@-25.43,-49.27,17z' }),
      row('C', { coordenadas: 'https://maps.app.goo.gl/abc' }),
      row('CAMBE', { endereco: '', coordenadas: '' }),
    ])

    expect(items[0].data).toMatchObject({ endereco: 'Av. Brasil, 1000', latitude: -24.9555, longitude: -53.4552 })
    expect(items[1].data).toMatchObject({ latitude: -25.43, longitude: -49.27 })
    expect(items[2]).toMatchObject({ acao: 'erro', motivo: expect.stringContaining('Coordenadas inválidas') })

    await applyBranchImport(COMPANY, items, ACTOR)
    const update = mocks.updateBranch.mock.calls[0][2]
    expect(update).not.toHaveProperty('endereco')
    expect(update).not.toHaveProperty('latitude')
  })

  describe('comparação com o cadastro', () => {
    const cascavel = { id: 'b-cvel', codigo: 'CASCAVEL', nome: 'Filial Cascavel', cidade: 'Cascavel', uf: 'PR', regionalId: 'r-33', endereco: '', latitude: null, longitude: null, ativa: true }
    const same = { codigo: 'CASCAVEL', nome: 'Filial Cascavel', cidade: 'Cascavel', uf: 'PR', regional: '33' }

    beforeEach(() => {
      mocks.listBranches.mockResolvedValue([cascavel, { ...cascavel, id: 'b-ina', codigo: 'INATIVA', ativa: false }])
      mocks.listRegions.mockResolvedValue([
        { id: 'r-33', codigo: '33', nome: 'Regional 33', ativa: true },
        { id: 'r-34', codigo: '34', nome: 'Oeste', ativa: true },
      ])
    })

    it('linha igual ao cadastro é "sem alteração" e não é gravada', async () => {
      const items = await planBranchImport(COMPANY, [same])

      expect(items[0]).toMatchObject({ acao: 'sem_alteracao', avisos: [] })
      expect(items[0].dados.antes).toBeUndefined()
      expect((await applyBranchImport(COMPANY, items, ACTOR)).atualizadas).toBe(0)
      expect(mocks.updateBranch).not.toHaveBeenCalled()
    })

    it('mostra o valor anterior do que muda e avisa os efeitos (UF, regional, filial inativa)', async () => {
      const items = await planBranchImport(
        COMPANY,
        [
          { ...same, nome: 'Cascavel Centro', uf: 'SC', regional: '34', coordenadas: '-24.9, -53.4' },
          { codigo: 'INATIVA', nome: 'Filial Cascavel', cidade: 'Toledo', uf: 'PR' },
        ],
      )

      expect(items[0].acao).toBe('atualizacao')
      expect(items[0].dados.antes).toEqual({ nome: 'Filial Cascavel', cidadeUf: 'Cascavel / PR', regional: '33', coordenadas: null })
      expect(items[0].dados).toMatchObject({ regional: '34 · Oeste', coordenadas: '-24.9, -53.4' })
      expect(items[0].avisos).toEqual([
        expect.stringContaining('UF muda de PR para SC: muda o preço'),
        expect.stringContaining('Regional muda de 33 para 34'),
      ])
      expect(items[1].avisos).toEqual(['Filial inativa: é atualizada e continua inativa'])
    })

    it('nome da regional: cria com o nome, renomeia a existente uma vez e recusa nome em conflito', async () => {
      const items = await planBranchImport(COMPANY, [
        { ...same, nome_da_regional: 'Norte do PR' },
        { ...same, codigo: 'B', nome_da_regional: 'Norte do PR' },
        { ...same, codigo: 'C', regional: '35', nome_da_regional: 'Litoral' },
        { ...same, codigo: 'D', nome_da_regional: 'Outro nome' },
        { ...same, codigo: 'E', regional: '36', nome_da_regional: 'Oeste' },
      ])

      expect(items.map((i) => i.acao)).toEqual(['atualizacao', 'nova', 'nova', 'erro', 'erro'])
      expect(items[0].avisos).toEqual(['Renomeia a regional 33: Regional 33 → Norte do PR'])
      expect(items[0].dados.antes).toEqual({ regional: '33' })
      expect(items[1].avisos).toEqual([])
      expect(items[2].avisos).toEqual(['Cria a regional 35 (Litoral)'])
      expect(items[3].motivo).toBe('A regional 33 está com nomes diferentes na planilha (Norte do PR e Outro nome)')
      expect(items[4].motivo).toBe('O nome Oeste já é da regional 34')

      mocks.updateRegion.mockImplementation(async (_c: string, id: string, input: { nome: string }) => ({ id, codigo: '33', nome: input.nome, ativa: true }))
      const result = await applyBranchImport(COMPANY, items, ACTOR)

      expect(result).toMatchObject({ regionaisCriadas: 1, regionaisRenomeadas: 1 })
      expect(mocks.updateRegion).toHaveBeenCalledTimes(1)
      expect(mocks.updateRegion.mock.calls[0].slice(1, 3)).toEqual(['r-33', { nome: 'Norte do PR' }])
      expect(mocks.createRegion.mock.calls[0][1]).toEqual({ codigo: '35', nome: 'Litoral', ativa: true })
    })
  })

  it('linha recusada ao gravar não interrompe as demais', async () => {
    mocks.createBranch.mockRejectedValueOnce(new DomainError(400, 'A regional não existe nesta empresa ou está inativa'))
    const items = await planBranchImport(COMPANY, [row('A'), row('B')])

    const result = await applyBranchImport(COMPANY, items, ACTOR)

    expect(result.criadas).toBe(1)
    expect(result.erros).toEqual([{ linha: 2, motivo: 'A regional não existe nesta empresa ou está inativa' }])
  })
})

describe('rotas /api/companies/{id}/branches/import', () => {
  it('sem branches.import → 403 mesmo com branches.edit', async () => {
    mocks.getAuthContext.mockResolvedValue(auth(['branches.edit']))

    const res = await importRoute(request('', [row('A')]), params)

    expect(res.status).toBe(403)
    expect(mocks.createBranch).not.toHaveBeenCalled()
  })

  it('empresa inexistente → 404, sem gravar nada', async () => {
    mocks.getAuthContext.mockResolvedValue(auth(['branches.import']))
    mocks.assertCompany.mockRejectedValue(new DomainError(404, 'Empresa não encontrada'))

    const [imported, validated] = await Promise.all([importRoute(request('', [row('A')]), params), validateRoute(request('/validate', [row('A')]), params)])

    expect([imported.status, validated.status]).toEqual([404, 404])
    expect(mocks.createBranch).not.toHaveBeenCalled()
    expect(mocks.recordAudit).not.toHaveBeenCalled()
  })

  it('validate: prévia por linha', async () => {
    mocks.getAuthContext.mockResolvedValue(auth(['branches.import']))

    const res = await validateRoute(request('/validate', [row('A', { uf: 'XX' }), row('B', { cidade: 'Toledo' })]), params)
    const body = await res.json()

    expect(res.status).toBe(200)
    expect(body.data.totais).toEqual({ nova: 1, atualizacao: 0, erro: 1 })
    expect(body.data.rows[0]).toMatchObject({ linha: 2, status: 'erro', motivo: expect.stringContaining('uf:') })
    expect(body.data.rows[1]).toMatchObject({ linha: 3, status: 'nova', dados: { codigo: 'B', cidadeUf: 'Toledo / PR', regional: '33', endereco: null, coordenadas: null } })
  })

  it('import: grava as válidas, conta as recusadas e audita os totais', async () => {
    mocks.getAuthContext.mockResolvedValue(auth(['branches.import']))

    const res = await importRoute(request('', [row('A'), row('B', { uf: 'XX' })]), params)
    const body = await res.json()

    expect(body.data).toMatchObject({ criadas: 1, atualizadas: 0, recusadas: 1 })
    expect(mocks.recordAudit).toHaveBeenCalledWith(
      expect.objectContaining({ companyId: COMPANY, entidade: 'ImportacaoFiliais', acao: 'IMPORTAR', depois: expect.objectContaining({ arquivoNome: 'filiais.xlsx', criadas: 1, recusadas: 1 }) }),
    )
  })
})

describe('limite de filiais do plano na importação (ZC-12, bloqueio inteiro)', () => {
  const limit = () => new PlanLimitError({ feature: 'filiais', plano: 'Lua', limite: 3, necessario: 2, saldo: 1 }, true)
  // 2 novas (A, B), 2 atualizações (TOLEDO ativa, CAMBE inativa) e 1 erro (C, UF inválida): só as novas contam.
  const rows = () => [row('A'), row('B'), row('TOLEDO', { cidade: 'Toledo nova' }), row('CAMBE', { cidade: 'Cambé nova' }), row('C', { uf: 'XX' })]

  it('prévia e gravação com filiais novas acima do saldo: 409 PLAN_LIMIT_REACHED, nada gravado nem auditado', async () => {
    mocks.getAuthContext.mockResolvedValue(auth(['branches.import']))
    vi.mocked(assertCanAdd).mockRejectedValueOnce(limit())
    const preview = await validateRoute(request('/validate', rows()), params)
    expect(preview.status).toBe(409)
    expect(assertCanAdd).toHaveBeenLastCalledWith(COMPANY, 'filiais', 2, { batch: true })
    vi.mocked(assertCanAdd).mockRejectedValueOnce(limit())
    const res = await importRoute(request('', rows()), params)
    expect(res.status).toBe(409)
    expect(await res.json()).toMatchObject({ code: 'PLAN_LIMIT_REACHED', error: expect.stringContaining('Esta operação precisa de 2, e restam 1.') })
    expect(assertCanAdd).toHaveBeenLastCalledWith(COMPANY, 'filiais', 2, { batch: true })
    expect(mocks.createBranch).not.toHaveBeenCalled()
    expect(mocks.updateBranch).not.toHaveBeenCalled()
    expect(mocks.createRegion).not.toHaveBeenCalled()
    expect(mocks.recordAudit).not.toHaveBeenCalled()
  })

  it('só atualizações (inclusive de filial inativa) e linhas com erro não passam pelo limite', async () => {
    mocks.getAuthContext.mockResolvedValue(auth(['branches.import']))
    vi.mocked(assertCanAdd).mockClear()
    await validateRoute(request('/validate', [row('TOLEDO', { cidade: 'Toledo nova' }), row('CAMBE', { cidade: 'Cambé nova' }), row('C', { uf: 'XX' })]), params)
    await importRoute(request('', [row('TOLEDO', { cidade: 'Toledo nova' }), row('CAMBE', { cidade: 'Cambé nova' })]), params)
    expect(assertCanAdd).not.toHaveBeenCalled()
    expect(mocks.updateBranch).toHaveBeenCalled()
  })
})
