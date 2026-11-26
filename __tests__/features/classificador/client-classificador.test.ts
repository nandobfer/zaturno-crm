import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Types } from 'mongoose'

const mocks = vi.hoisted(() => ({
  client: null as Record<string, unknown> | null,
  ready: null as Record<string, unknown> | null,
  text: null as string | null,
  cached: null as { texto: string } | null,
  saveExplanation: vi.fn(),
  quote: null as Record<string, unknown> | null,
  bulkWrite: vi.fn(),
  clientUpdate: vi.fn(),
  purchases: [] as Array<{ data: Date }>,
}))

const chain = (value: () => unknown) => {
  const query = { select: () => query, sort: () => query, limit: () => query, lean: () => Promise.resolve(value()) }
  return query
}

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/features/clients/services/client-access', () => ({ findScopedClient: vi.fn(async () => mocks.client) }))
vi.mock('@/features/classificador/services/settings-store', async (original) => ({
  ...(await original<typeof import('@/features/classificador/services/settings-store')>()),
  loadClassificador: vi.fn(async () => ({
    ativo: true,
    pesos: { recencia: 30, frequencia: 30, valor: 30, variedade: 10, resposta: 0 },
    classes: [{ id: 'aaaaaaaaaaaaaaaaaaaaaaa1', nome: 'Ouro', cor: 'amarelo', notaMin: 70 }],
    recompra: { periodoMeses: 12, tolerancia: 20, minimoCompras: 2 },
  })),
}))
vi.mock('@/features/classificador/services/ai-call', () => ({ readyFeature: vi.fn(async () => mocks.ready), generateText: vi.fn(async () => mocks.text) }))
vi.mock('@/features/classificador/services/catalog', () => ({ loadCatalogFamilies: vi.fn(async () => ({ familyOf: () => 'Pneus', active: new Set(), names: new Map() })) }))
vi.mock('@/lib/db/models/ClassificadorExplanation', () => ({ ClassificadorExplanation: { findOne: () => chain(() => mocks.cached), updateOne: mocks.saveExplanation } }))
vi.mock('@/lib/db/models/ClassificadorSettings', () => ({ ClassificadorSettings: { findOne: () => chain(() => null) } }))
vi.mock('@/lib/db/models/ClientPurchase', () => ({ ClientPurchase: { find: () => chain(() => mocks.purchases), bulkWrite: mocks.bulkWrite, deleteMany: vi.fn(async () => ({ deletedCount: 1 })) } }))
vi.mock('@/lib/db/models/Quote', () => ({ Quote: { findOne: () => chain(() => mocks.quote) } }))
vi.mock('@/lib/db/models/Offer', () => ({ Offer: { find: () => chain(() => []) } }))
vi.mock('@/lib/db/models/Client', () => ({ Client: { updateOne: mocks.clientUpdate } }))

import { getClientExplanation, getClientClassificador, mentionsMoney } from '@/features/classificador/services/client-classificador-service'
import { generateText } from '@/features/classificador/services/ai-call'
import { recordConversionPurchases } from '@/features/classificador/services/purchase-store-service'
import { companyCtx } from '../../helpers/auth'

const classified = () => ({
  _id: new Types.ObjectId(),
  razaoSocial: 'Cliente',
  frequenciaCompra12mDias: 90,
  ultimaCompraEm: new Date('2026-10-01'),
  classificador: {
    classeId: new Types.ObjectId('aaaaaaaaaaaaaaaaaaaaaaa1'),
    nota: 72,
    sinais: { recencia: 90, frequencia: 60, valor: 75, variedade: 40, resposta: 0 },
    recompra: 'momento',
    proximaCompraEm: new Date('2026-12-30'),
    classificadoEm: new Date('2026-10-20'),
    mudanca: { deNome: 'Prata', deCor: 'cinza', em: new Date('2026-10-10') },
  },
})

beforeEach(() => {
  vi.clearAllMocks()
  mocks.client = classified()
  mocks.ready = { provider: 'gemini', model: 'm', instructions: '' }
  mocks.text = null
  mocks.cached = null
})

describe('Classificador na ficha do cliente', () => {
  it('selo, notas dos sinais (Valor só como nota) e a última mudança de classe', async () => {
    const data = await getClientClassificador(companyCtx(['vendedor']), 'x')
    expect(data.badge).toMatchObject({ classe: { nome: 'Ouro' }, nota: 72, recompra: 'momento' })
    expect(data.sinais.find((item) => item.sinal === 'valor')).toEqual({ sinal: 'valor', nota: 75, peso: 30 })
    expect(data.mudanca).toEqual({ de: { nome: 'Prata', cor: 'cinza' }, em: new Date('2026-10-10').toISOString() })
  })

  it('IA indisponível: o "Por que" mostra só as notas, sem erro', async () => {
    mocks.ready = null
    expect(await getClientExplanation(companyCtx(['vendedor']), 'x')).toEqual({ texto: null })
  })

  it('explicação nunca cita valores em dinheiro', async () => {
    mocks.text = 'Comprou R$ 12.500,00 nos últimos meses.'
    expect(await getClientExplanation(companyCtx(['vendedor']), 'x')).toEqual({ texto: null })
    expect(mentionsMoney('Compra em média a cada 3 meses e leva 4 famílias diferentes.')).toBe(false)
    mocks.text = 'Compra em média a cada 3 meses, comprou há 20 dias e leva 4 famílias diferentes.'
    expect((await getClientExplanation(companyCtx(['vendedor']), 'x')).texto).toContain('a cada 3 meses')
    expect(mocks.saveExplanation).toHaveBeenCalled()
  })
})

describe('Compras pela conversão', () => {
  const quoteId = new Types.ObjectId()
  const input = () => ({ leadId: new Types.ObjectId(), clientId: new Types.ObjectId(), quoteId, at: new Date('2026-10-20') })

  it('converter grava os itens da cotação aceita e recalcula a frequência do cliente', async () => {
    mocks.quote = { _id: quoteId, codigo: 'COT-1', itens: [{ _id: new Types.ObjectId(), productId: new Types.ObjectId(), descricao: 'Pneu', quantidade: 2, subtotal: 900 }] }
    mocks.purchases = [{ data: new Date('2026-07-22') }, { data: new Date('2026-10-20') }]
    await recordConversionPurchases('aaaaaaaaaaaaaaaaaaaaaaaa', input())
    expect(mocks.bulkWrite).toHaveBeenCalledTimes(1)
    expect(mocks.clientUpdate).toHaveBeenCalledWith(expect.anything(), { $set: expect.objectContaining({ frequenciaCompra12mDias: 90 }) })
  })

  it('alternativa que o cliente não levou não vira compra (#122)', async () => {
    const levou = new Types.ObjectId()
    mocks.quote = {
      _id: quoteId, codigo: 'COT-1',
      itens: [
        { _id: levou, productId: new Types.ObjectId(), descricao: 'Pneu 112H', quantidade: 4, subtotal: 6395.6, aceito: null },
        { _id: new Types.ObjectId(), productId: new Types.ObjectId(), descricao: 'Pneu 112T', quantidade: 4, subtotal: 5967.6, aceito: false },
      ],
    }
    mocks.purchases = [{ data: new Date('2026-10-20') }]
    await recordConversionPurchases('aaaaaaaaaaaaaaaaaaaaaaaa', input())
    const ops = mocks.bulkWrite.mock.calls[0]![0] as Array<{ updateOne: { filter: { chave: string }; update: { $set: { descricao: string } } } }>
    expect(ops.map((op) => op.updateOne.update.$set.descricao)).toEqual(['Pneu 112H'])
    expect(ops[0]!.updateOne.filter.chave).toBe(`${String(quoteId)}:${String(levou)}`)
  })
})
