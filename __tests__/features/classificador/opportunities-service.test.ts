import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Types } from 'mongoose'

const mocks = vi.hoisted(() => ({
  loaded: null as unknown,
  rows: [] as Array<Record<string, unknown>>,
  total: 0,
  totals: [] as Array<{ _id: { classe: Types.ObjectId | null; recompra: string }; total: number }>,
  branches: [] as Array<{ _id: Types.ObjectId; nome: string }>,
}))

const chain = (value: () => unknown) => {
  const query = { select: () => query, sort: () => query, skip: () => query, limit: () => query, lean: () => Promise.resolve(value()) }
  return query
}

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/db/models/Client', () => ({
  Client: {
    find: vi.fn(() => chain(() => mocks.rows)),
    countDocuments: vi.fn(async () => mocks.total),
    aggregate: vi.fn(async () => mocks.totals),
  },
}))
vi.mock('@/lib/db/models/Branch', () => ({ Branch: { find: () => chain(() => mocks.branches) } }))
vi.mock('@/features/users/services/user-display-names', () => ({ userDisplayNames: vi.fn(async () => new Map()) }))
vi.mock('@/features/classificador/services/settings-store', () => ({ loadClassificador: vi.fn(async () => mocks.loaded) }))

import { Client } from '@/lib/db/models/Client'
import { listOpportunities } from '@/features/classificador/services/opportunities-service'
import { companyCtx, IDS, sellerWithBolsaoCtx } from '../../helpers/auth'

const OURO = 'aaaaaaaaaaaaaaaaaaaaaaa1'
const PRATA = 'aaaaaaaaaaaaaaaaaaaaaaa2'
const NO_CLASS = 'sem_classe'

const loaded = (over: Record<string, unknown> = {}) => ({
  ativo: true,
  ativoEmpresa: true,
  ativoGlobal: true,
  ativadoEm: null,
  janelaMeses: 12,
  pesos: { recencia: 40, frequencia: 30, valor: 30, variedade: 0, resposta: 0 },
  classes: [
    { id: OURO, nome: 'Ouro', cor: 'amarelo', notaMin: 70 },
    { id: PRATA, nome: 'Prata', cor: 'cinza', notaMin: 40 },
  ],
  recompra: { periodoMeses: 12, tolerancia: 20, minimoCompras: 2 },
  sugestaoIa: null,
  execucao: { status: 'ociosa', pendente: false, iniciadaEm: null, concluidaEm: null, falha: null },
  classificadoEm: null,
  primeiraClassificacaoEm: null,
  updatedAt: null,
  ...over,
})

const client = (over: Record<string, unknown> = {}) => ({
  _id: new Types.ObjectId(),
  razaoSocial: 'Cliente',
  classificador: { classeId: new Types.ObjectId(OURO), nota: 80, recompra: 'momento', proximaCompraEm: null, classeNotaMin: 70 },
  ultimaCompraEm: new Date('2026-09-20T00:00:00Z'),
  frequenciaCompra12mDias: 30,
  frequenciaCompra24mDias: 45,
  vendedorId: null,
  filialId: null,
  ...over,
})

beforeEach(() => {
  vi.clearAllMocks()
  mocks.loaded = loaded()
  mocks.rows = []
  mocks.total = 0
  mocks.totals = []
  mocks.branches = []
})

describe('Oportunidades — totais por agregado com o escopo da empresa', () => {
  it('o $match do agregado leva companyId como ObjectId (aggregate não converte string)', async () => {
    mocks.rows = [client()]
    mocks.total = 1
    mocks.totals = [{ _id: { classe: new Types.ObjectId(OURO), recompra: 'momento' }, total: 1 }]

    await listOpportunities(companyCtx(['admin'], []), { offset: 0, limit: 50 })

    const pipeline = (Client.aggregate as unknown as { mock: { calls: unknown[][] } }).mock.calls[0]![0] as Array<Record<string, unknown>>
    const match = pipeline[0]!.$match as { $and: Array<Record<string, unknown>> }
    const scoped = match.$and[0]!
    expect(scoped.companyId).toBeInstanceOf(Types.ObjectId)
    expect(String(scoped.companyId)).toBe(IDS.companyA)
    // Lista e total usam o mesmo filtro dos cartões.
    const findFilter = (Client.find as unknown as { mock: { calls: unknown[][] } }).mock.calls[0]![0]
    expect(findFilter).toEqual(match)
    expect((Client.countDocuments as unknown as { mock: { calls: unknown[][] } }).mock.calls[0]![0]).toEqual(match)
  })

  it('monta os cartões na ordem das classes, com "Sem classe" no fim', async () => {
    mocks.rows = [client()]
    mocks.total = 3822
    mocks.totals = [
      { _id: { classe: new Types.ObjectId(PRATA), recompra: 'momento' }, total: 295 },
      { _id: { classe: new Types.ObjectId(PRATA), recompra: 'atrasado' }, total: 1833 },
      { _id: { classe: new Types.ObjectId(OURO), recompra: 'momento' }, total: 326 },
      { _id: { classe: new Types.ObjectId(OURO), recompra: 'atrasado' }, total: 765 },
      { _id: { classe: null, recompra: 'momento' }, total: 5 },
      { _id: { classe: null, recompra: 'atrasado' }, total: 10 },
      // Classe excluída depois da classificação conta como "Sem classe".
      { _id: { classe: new Types.ObjectId('bbbbbbbbbbbbbbbbbbbbbbbb'), recompra: 'atrasado' }, total: 7 },
    ]

    const result = await listOpportunities(companyCtx(['admin'], []), { offset: 0, limit: 50 })

    expect(result.totais).toEqual([
      { classeId: OURO, momento: 326, atrasado: 765 },
      { classeId: PRATA, momento: 295, atrasado: 1833 },
      { classeId: NO_CLASS, momento: 5, atrasado: 17 },
    ])
    expect(result.total).toBe(3822)
  })

  it('sem filtro de recompra na query, os cartões contam momento e atrasado', async () => {
    await listOpportunities(companyCtx(['admin'], []), { offset: 0, limit: 50 })
    const match = ((Client.aggregate as unknown as { mock: { calls: unknown[][] } }).mock.calls[0]![0] as Array<Record<string, unknown>>)[0]!.$match as { $and: Array<Record<string, unknown>> }
    expect(match.$and[1]).toEqual({ 'classificador.recompra': { $in: ['momento', 'atrasado'] } })
  })

  it('sem "Ver o Bolsão", a carteira restrita não inclui os clientes sem vendedor', async () => {
    await listOpportunities(companyCtx(['vendedor']), { offset: 0, limit: 50 })
    const match = ((Client.aggregate as unknown as { mock: { calls: unknown[][] } }).mock.calls[0]![0] as Array<Record<string, unknown>>)[0]!.$match as { $and: Array<Record<string, unknown>> }
    const carteira = match.$and[0]!.vendedorId as { $in: Array<Types.ObjectId | null> }
    expect(carteira.$in).toHaveLength(1)
    expect(carteira.$in[0]).toBeInstanceOf(Types.ObjectId)
  })

  it('com "Ver o Bolsão", a carteira inclui os clientes sem vendedor', async () => {
    await listOpportunities(sellerWithBolsaoCtx(), { offset: 0, limit: 50 })
    const match = ((Client.aggregate as unknown as { mock: { calls: unknown[][] } }).mock.calls[0]![0] as Array<Record<string, unknown>>)[0]!.$match as { $and: Array<Record<string, unknown>> }
    expect((match.$and[0]!.vendedorId as { $in: unknown[] }).$in).toContain(null)
  })

  it('Classificador desligado nesta empresa → 409', async () => {
    mocks.loaded = loaded({ ativo: false })
    await expect(listOpportunities(companyCtx(['admin'], []), { offset: 0, limit: 50 })).rejects.toMatchObject({ status: 409, code: 'CLASSIFICADOR_OFF' })
    expect(Client.aggregate).not.toHaveBeenCalled()
  })
})
