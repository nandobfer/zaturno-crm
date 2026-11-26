import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  clients: [] as Array<Record<string, unknown>>,
}))

vi.mock('@/features/classificador/services/settings-service', () => ({ assertCanConfigure: vi.fn(async () => undefined) }))
vi.mock('@/features/classificador/services/ai-call', () => ({
  readyFeature: vi.fn(async () => ({ provider: 'gemini', model: 'm' })),
  generateText: vi.fn(async () => null),
  extractJson: vi.fn((text: string) => text),
}))
vi.mock('@/features/classificador/services/settings-store', () => ({
  loadClassificador: vi.fn(async () => ({
    ativo: true,
    janelaMeses: 12,
    pesos: { recencia: 40, frequencia: 30, valor: 30, variedade: 0, resposta: 0 },
    classes: [
      { id: 'aaaaaaaaaaaaaaaaaaaaaaa1', nome: 'Ouro', cor: 'amarelo', notaMin: 70 },
      { id: 'aaaaaaaaaaaaaaaaaaaaaaa2', nome: 'Prata', cor: 'cinza', notaMin: 40 },
      { id: 'aaaaaaaaaaaaaaaaaaaaaaa3', nome: 'Bronze', cor: 'laranja', notaMin: 0 },
    ],
    recompra: { periodoMeses: 12, tolerancia: 20, minimoCompras: 2 },
    variedadeBase: 'produtos',
  })),
}))
vi.mock('@/features/classificador/services/base-data', () => ({
  loadBaseData: vi.fn(async () => ({ clients: mocks.clients, stored: new Map(), purchasesByClient: new Map(), responsesByClient: new Map() })),
}))
vi.mock('@/features/classificador/services/catalog', () => ({
  loadCatalogFamilies: vi.fn(async () => ({ familyOf: () => null, names: new Map([['p1', {}], ['p2', {}], ['p3', {}]]), active: [] })),
  publishClassificadorEvent: vi.fn(),
}))
vi.mock('@/lib/db/models/ClassificadorSettings', () => ({ ClassificadorSettings: { updateOne: vi.fn() } }))

import { suggestWeights } from '@/features/classificador/services/weights-suggestion-service'
import { generateText } from '@/features/classificador/services/ai-call'
import type { CompanyContext } from '@/lib/auth/context'

const NOW = new Date('2026-10-23T12:00:00Z')
const daysAgo = (days: number) => new Date(NOW.getTime() - days * 86_400_000)
const ctx = { companyId: 'aaaaaaaaaaaaaaaaaaaaaaaa' } as CompanyContext

beforeEach(() => {
  vi.clearAllMocks()
  mocks.clients = []
})

describe('Sugerir pesos e cortes', () => {
  it('sem compras na janela de análise: 422 sem chamar a IA', async () => {
    mocks.clients = [{ id: 'c1', ultimaCompraEm: daysAgo(10), frequencia12m: null, frequencia24m: null }]
    await expect(suggestWeights(ctx, NOW)).rejects.toMatchObject({ status: 422, code: 'NO_PURCHASES' })
    expect(generateText).not.toHaveBeenCalled()
  })
})
