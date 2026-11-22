import { beforeEach, describe, expect, it, vi } from 'vitest'
import { planLimitsMock } from '../../helpers/plan-limits'

const mocks = vi.hoisted(() => ({
  regionFind: vi.fn(),
  regionBulk: vi.fn(),
  branchFind: vi.fn(),
  branchBulk: vi.fn(),
  existing: vi.fn(),
  clientBulk: vi.fn(),
  clientsAfter: vi.fn(),
  contactBulk: vi.fn(),
  markSuccess: vi.fn(),
  markFailure: vi.fn(),
  recordAudit: vi.fn(),
  members: vi.fn(),
  fieldDefs: vi.fn(),
  saveOptions: vi.fn(),
  scheduleImportance: vi.fn(),
}))
vi.mock('@/features/company-plan/services/plan-limits', () => planLimitsMock())
vi.mock('@/features/client-importance/services/importance-service', () => ({ scheduleImportanceRecalc: mocks.scheduleImportance }))
const chain = (value: unknown) => {
  const query = { select: () => query, lean: () => Promise.resolve(value) }
  return query
}
let clientFind = 0

vi.mock('@/lib/db/models/Region', () => ({ Region: { find: () => chain(mocks.regionFind()), bulkWrite: mocks.regionBulk } }))
vi.mock('@/lib/db/models/Branch', () => ({ Branch: { find: () => chain(mocks.branchFind()), bulkWrite: mocks.branchBulk } }))
vi.mock('@/lib/db/models/Client', () => ({ Client: { find: () => chain(clientFind++ === 0 ? mocks.existing() : mocks.clientsAfter()), bulkWrite: mocks.clientBulk } }))
vi.mock('@/lib/db/models/Contact', () => ({ Contact: { distinct: vi.fn(async () => []), find: () => chain([]), bulkWrite: mocks.contactBulk } }))
vi.mock('@/lib/db/models/Lead', () => ({ Lead: { distinct: vi.fn(async () => []) } }))
vi.mock('@/features/data-sources/services/data-source-service', () => ({ markSyncSuccess: mocks.markSuccess, markSyncFailure: mocks.markFailure }))
vi.mock('@/features/users/services/company-members', () => ({ listCompanyMembers: mocks.members }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/lib/pusher/channels', () => ({ publishCompanyEvent: vi.fn() }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn() }) }))
vi.mock('@/features/data-sources/engine/custom-fields', async () => {
  const actual = await vi.importActual<typeof import('@/features/data-sources/engine/custom-fields')>('@/features/data-sources/engine/custom-fields')
  return { ...actual, sourceCustomFields: mocks.fieldDefs, saveSourceListOptions: mocks.saveOptions }
})

import { applyExternalClients } from '@/features/data-sources/engine/clients'
import { assertCanAdd, PlanLimitError } from '@/features/company-plan/services/plan-limits'

const COMPANY = 'aaaaaaaaaaaaaaaaaaaaaaaa'
const API = { id: 'ffffffffffffffffffffff02', conector: 'api' as const, nome: 'API de entrada' }
const SUL = '333333333333333333333333'
const CASCAVEL = '111111111111111111111111'
const now = new Date('2026-10-01T10:00:00Z')

type Op = Record<string, { filter?: Record<string, unknown>; update?: Record<string, Record<string, unknown>>; document?: Record<string, unknown> }>

beforeEach(() => {
  vi.clearAllMocks()
  clientFind = 0
  mocks.regionFind.mockReturnValue([{ _id: SUL, codigo: 'SUL' }])
  mocks.branchFind.mockReturnValue([{ _id: CASCAVEL, codigo: 'CASCAVEL', externo: null }])
  mocks.regionBulk.mockResolvedValue({})
  mocks.branchBulk.mockResolvedValue({})
  mocks.existing.mockReturnValue([])
  mocks.clientsAfter.mockReturnValue([])
  mocks.members.mockResolvedValue([])
  mocks.fieldDefs.mockResolvedValue([])
  mocks.saveOptions.mockResolvedValue(undefined)
})

describe('motor de clientes (regras da API de entrada)', () => {
  const doc = '11222333000181'

  it('limite de clientes do plano (ZC-12): clientes novos acima do saldo recusam o lote inteiro, inclusive as atualizações, e ficam no log da fonte', async () => {
    mocks.existing.mockReturnValue([{ _id: 'c-old', documento: '11444777000161', razaoSocial: 'Antigo', filialId: CASCAVEL, externo: null }])
    mocks.fieldDefs.mockResolvedValue([{ id: 'f', chave: 'classe_abc', rotulo: 'Classe', tipo: 'lista', opcoes: ['A'], obrigatorio: false, preenchidoPor: 'fonte', colunaFonte: null }])
    vi.mocked(assertCanAdd).mockRejectedValueOnce(new PlanLimitError({ feature: 'clientes', plano: 'Lua', limite: 10, necessario: 1, saldo: 0 }, true))
    const items = [
      { codigoExterno: 'C-1', documento: doc, razaoSocial: 'Novo', filial: 'CASCAVEL', campos: { classe_abc: 'Nova opção' } },
      { codigoExterno: 'C-2', documento: '11444777000161', razaoSocial: 'Atualizado', filial: 'CASCAVEL' },
    ]
    await expect(applyExternalClients({ companyId: COMPANY, source: API, now, desde: null, items })).rejects.toMatchObject({ code: 'PLAN_LIMIT_REACHED' })
    expect(assertCanAdd).toHaveBeenCalledWith(COMPANY, 'clientes', 1, { batch: true })
    expect(mocks.clientBulk).not.toHaveBeenCalled()
    expect(mocks.markSuccess).not.toHaveBeenCalled()
    // A opção nova da lista não é gravada no campo da empresa quando o lote é recusado.
    expect(mocks.saveOptions).not.toHaveBeenCalled()
    expect(mocks.markFailure).toHaveBeenCalledWith(API.id, 'clientes', now, expect.stringContaining('Seu plano Lua permite 10 clientes cadastrados'))
  })

  it('filial pelo código do CRM quando não há vínculo com a fonte; sem filial ou código que não é do CRM → ignorado', async () => {
    const result = await applyExternalClients({ companyId: COMPANY, source: API, now, desde: null, items: [{ codigoExterno: 'C-1', documento: doc, razaoSocial: 'Exemplo', filial: 'cascavel' }, { codigoExterno: 'C-2', documento: '11444777000161', razaoSocial: 'Sem filial' }, { codigoExterno: 'C-3', documento: '11222333000262', razaoSocial: 'Outra', filial: 'LJ-99' }] })
    const [op] = (mocks.clientBulk.mock.calls[0]![0] as Op[]).map((item) => item.updateOne!)
    expect(String(op!.update!.$set!.filialId)).toBe(CASCAVEL)
    expect(result.detalhes).toEqual([
      { indice: 1, codigo: 'C-2', motivo: 'informe a filial' },
      { indice: 2, codigo: 'C-3', motivo: 'filial inexistente no CRM' },
    ])
  })

  it('campo omitido mantém o valor do cliente que já existe; null limpa', async () => {
    mocks.existing.mockReturnValue([{ _id: 'c1', documento: doc, razaoSocial: 'Exemplo Ltda', nomeFantasia: 'Exemplo', cidade: 'Cascavel', filialId: CASCAVEL, vendedorId: null, externo: null }])
    await applyExternalClients({ companyId: COMPANY, source: API, now, desde: null, items: [{ codigoExterno: 'C-1', documento: doc, cidade: 'Toledo', email: null }] })
    const $set = ((mocks.clientBulk.mock.calls[0]![0] as Op[])[0]!.updateOne!.update!.$set)!
    expect($set).toMatchObject({ razaoSocial: 'Exemplo Ltda', nomeFantasia: 'Exemplo', cidade: 'Toledo', email: null, externo: { codigo: 'C-1' } })
    expect(String($set.filialId)).toBe(CASCAVEL)
    for (const field of ['uf', 'endereco', 'ultimaCompraEm', 'vendedorId']) expect($set).not.toHaveProperty(field)
  })

  it('faturamento de 12 meses da API (issue #87): grava o total; omitido mantém; null limpa; e agenda a Importância', async () => {
    mocks.existing.mockReturnValue([{ _id: 'c1', documento: doc, razaoSocial: 'Exemplo Ltda', cidade: 'Cascavel', filialId: CASCAVEL, vendedorId: null, externo: null, totalCompra12m: 10 }])
    await applyExternalClients({ companyId: COMPANY, source: API, now, desde: null, items: [{ codigoExterno: 'C-1', documento: doc, faturamento12m: 152340.555 }] })
    expect((mocks.clientBulk.mock.calls[0]![0] as Op[])[0]!.updateOne!.update!.$set).toMatchObject({ totalCompra12m: 152340.56 })
    expect(mocks.scheduleImportance).toHaveBeenCalledWith(COMPANY)
    clientFind = 0
    await applyExternalClients({ companyId: COMPANY, source: API, now, desde: null, items: [{ codigoExterno: 'C-1', documento: doc }] })
    expect((mocks.clientBulk.mock.calls[1]![0] as Op[])[0]!.updateOne!.update!.$set).not.toHaveProperty('totalCompra12m')
    clientFind = 0
    await applyExternalClients({ companyId: COMPANY, source: API, now, desde: null, items: [{ codigoExterno: 'C-1', documento: doc, faturamento12m: null }] })
    expect((mocks.clientBulk.mock.calls[2]![0] as Op[])[0]!.updateOne!.update!.$set).toMatchObject({ totalCompra12m: null })
  })

  it('campos personalizados da fonte: grava só o que mudou (campos.{chave}); chave desconhecida ou valor inválido ignora o cliente com o motivo', async () => {
    const field = (chave: string, extra: Record<string, unknown>) => ({ id: 'f', chave, rotulo: chave, tipo: 'texto', opcoes: [], obrigatorio: false, preenchidoPor: 'fonte', colunaFonte: null, ...extra })
    mocks.fieldDefs.mockResolvedValue([field('classe_abc', { tipo: 'lista', opcoes: ['A', 'B'] }), field('frota', { tipo: 'numero' })])
    mocks.existing.mockReturnValue([{ _id: 'c1', documento: doc, razaoSocial: 'Exemplo Ltda', cidade: 'Cascavel', filialId: CASCAVEL, vendedorId: null, externo: { fonteId: API.id, codigo: 'C-1' }, campos: { classe_abc: 'A', frota: 3 } }])
    const result = await applyExternalClients({
      companyId: COMPANY, source: API, now, desde: null,
      items: [
        { codigoExterno: 'C-1', documento: doc, campos: { classe_abc: 'a', frota: '12' } },
        { codigoExterno: 'C-2', documento: '11444777000161', razaoSocial: 'Outro', filial: 'CASCAVEL', campos: { segmento: 'x' } },
        { codigoExterno: 'C-3', documento: '52998224725', razaoSocial: 'Terceiro', filial: 'CASCAVEL', campos: { frota: 'muitos' } },
      ],
    })
    const ops = (mocks.clientBulk.mock.calls[0]![0] as Op[]).map((item) => item.updateOne!)
    expect(ops).toHaveLength(1)
    expect(ops[0]!.update!.$set).toMatchObject({ 'campos.frota': 12 })
    expect(ops[0]!.update!.$set).not.toHaveProperty('campos.classe_abc')
    expect(result.atualizados).toBe(1)
    expect(result.detalhes).toEqual([
      { indice: 1, codigo: 'C-2', motivo: 'campo segmento não é preenchido pela fonte' },
      { indice: 2, codigo: 'C-3', motivo: expect.stringMatching(/informe um número/) },
    ])
    expect(mocks.saveOptions).toHaveBeenCalledWith(COMPANY, expect.objectContaining({ added: [] }))
  })

  it('sem `campos` em nenhum item (ERP), não consulta os campos personalizados', async () => {
    await applyExternalClients({ companyId: COMPANY, source: API, now, desde: null, items: [{ codigoExterno: 'C-1', documento: doc, razaoSocial: 'Exemplo', filial: 'CASCAVEL' }] })
    expect(mocks.fieldDefs).not.toHaveBeenCalled()
  })
})

describe('opções novas das listas da fonte (ZC-12)', () => {
  it('calcula as opções novas sem gravar; só o lote aceito grava', async () => {
    const { planSourceListOptions } = await vi.importActual<typeof import('@/features/data-sources/engine/custom-fields')>('@/features/data-sources/engine/custom-fields')
    const def = { id: 'f', chave: 'classe_abc', rotulo: 'Classe', tipo: 'lista', opcoes: ['A'], obrigatorio: false, preenchidoPor: 'fonte', colunaFonte: null } as never
    const plan = planSourceListOptions([def], [{ classe_abc: 'a' }, { classe_abc: 'Nova' }])
    expect(plan.defs[0]!.opcoes).toEqual(['A', 'Nova'])
    expect(plan.added).toEqual([{ def, opcoes: ['Nova'] }])
    mocks.fieldDefs.mockResolvedValue([def])
    await applyExternalClients({ companyId: COMPANY, source: API, now, desde: null, items: [{ codigoExterno: 'C-1', documento: '11222333000181', razaoSocial: 'Novo', filial: 'CASCAVEL', campos: { classe_abc: 'Nova' } }] })
    expect(mocks.saveOptions).toHaveBeenCalledWith(COMPANY, expect.objectContaining({ added: [expect.objectContaining({ opcoes: ['Nova'] })] }))
    expect(mocks.saveOptions.mock.invocationCallOrder[0]!).toBeLessThan(mocks.clientBulk.mock.invocationCallOrder[0]!)
  })
})
