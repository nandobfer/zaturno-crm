import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  chunks: [] as Array<Record<string, unknown>>,
  generateAi: vi.fn(),
  documentUpdate: vi.fn(async () => ({ matchedCount: 1, modifiedCount: 1 })),
  suggestionWrite: vi.fn(),
}))

const chain = (value: () => unknown) => {
  const query = { select: () => query, sort: () => query, limit: () => query, lean: () => Promise.resolve(value()) }
  return query
}

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/ai/generate', () => ({ generateAi: mocks.generateAi }))
vi.mock('@/features/ai/server/settings', () => ({
  loadAiFeature: vi.fn(async () => ({ settings: { enabled: true, provider: 'gemini', model: 'm', variant: null, temperature: null, maxOutputTokens: null, fallback: null, instructions: 'x', timeoutSeconds: 60 } })),
  availabilityOf: vi.fn(async () => ({ available: true, reason: null })),
}))
vi.mock('@/features/sales-agent/services/settings-service', () => ({ loadSalesAgentSettings: vi.fn(async () => ({ config: { conhecimento: { familiaAtributo: null } } })) }))
vi.mock('@/features/sales-agent/services/catalog-service', () => ({ publicProductAttributes: vi.fn(async () => []) }))
vi.mock('@/lib/db/models/Product', () => ({ Product: { find: () => chain(() => []) } }))
vi.mock('@/lib/db/models/SalesAgentCard', () => ({ SalesAgentCard: { find: () => chain(() => []) } }))
vi.mock('@/lib/db/models/SalesAgentKnowledgeChunk', () => ({ SalesAgentKnowledgeChunk: { find: () => chain(() => mocks.chunks), bulkWrite: vi.fn() } }))
vi.mock('@/lib/db/models/SalesAgentKnowledgeDocument', () => ({ SalesAgentKnowledgeDocument: { updateOne: mocks.documentUpdate } }))
vi.mock('@/lib/db/models/SalesAgentKnowledgeSuggestion', () => ({ SalesAgentKnowledgeSuggestion: { bulkWrite: mocks.suggestionWrite, countDocuments: vi.fn(async () => 0) } }))

import { analyzeKnowledgeDocument } from '@/features/sales-agent/knowledge/suggestion-service'
import type { ISalesAgentKnowledgeDocument } from '@/lib/db/models/SalesAgentKnowledgeDocument'

const doc = { _id: 'bbbbbbbbbbbbbbbbbbbbbbbb', companyId: 'aaaaaaaaaaaaaaaaaaaaaaaa', leitura: { versao: 1, janelasAnalisadas: 0 } } as unknown as ISalesAgentKnowledgeDocument
/** Dois trechos grandes = duas janelas de análise (40 mil caracteres cada). */
const twoWindows = () => [
  { _id: 'c1', ordem: 0, origem: 'Página 1', texto: 'X Multi Z '.repeat(3000) },
  { _id: 'c2', ordem: 1, origem: 'Página 2', texto: 'X Multi D '.repeat(3000) },
]
const EMPTY = JSON.stringify({ familias: [], fichas: [], modelos: [], atributosNovos: [] })
const run = () => analyzeKnowledgeDocument(doc, Date.now() + 60_000)

beforeEach(() => {
  vi.clearAllMocks()
  mocks.chunks = twoWindows()
})

describe('análise do documento lido (sugestões)', () => {
  it('falha do provedor de IA devolve o motivo e não marca a janela como analisada (a leitura tenta de novo)', async () => {
    mocks.generateAi.mockResolvedValue({ ok: false, error: 'Limite de uso do provedor de IA atingido' })
    await expect(run()).resolves.toEqual({ done: false, count: 0, error: 'Limite de uso do provedor de IA atingido' })
    expect(mocks.generateAi).toHaveBeenCalledTimes(1)
    expect(mocks.documentUpdate).not.toHaveBeenCalled()
    expect(mocks.suggestionWrite).not.toHaveBeenCalled()
  })

  it('resposta fora do JSON pula só aquela janela; as demais seguem e zeram as tentativas', async () => {
    mocks.generateAi.mockResolvedValueOnce({ ok: true, text: 'não é JSON' }).mockResolvedValueOnce({ ok: true, text: EMPTY })
    await expect(run()).resolves.toEqual({ done: true, count: 0 })
    expect(mocks.documentUpdate).toHaveBeenCalledTimes(2)
    expect(mocks.documentUpdate).toHaveBeenLastCalledWith(expect.anything(), { $set: { 'leitura.janelasAnalisadas': 2, 'leitura.tentativas': 0 } })
  })
})
