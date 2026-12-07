import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * ZC-85: turno do Agente Garimpeiro com o motor "Nativo" — a busca é a do provedor do modelo da tentativa em andamento.
 * O turno, as ferramentas, a lista de motores e o motor Nativo são os reais; só a geração (turno e chamadas separadas) e
 * as ferramentas nativas da lib são dublês.
 */

const mocks = vi.hoisted(() => ({ generate: vi.fn(), nativeTools: vi.fn(), steps: vi.fn(), bump: vi.fn() }))

vi.mock('@/lib/ai/generate', () => ({ generateAi: mocks.generate }))
vi.mock('@nandobfer/integracoes/ia/server', () => ({ nativeWebTools: mocks.nativeTools }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/features/garimpeiro/services/reason-service', () => ({ activeReasonRefs: async () => [], reasonExamples: async () => new Map(), reasonTexts: async () => new Map() }))
vi.mock('@/features/engramind/server/memory-context', () => ({ getMemoryContext: async () => ({ block: '' }) }))
vi.mock('@/features/engramind/server/memories', () => ({ agentClient: vi.fn(), createChannelMemory: vi.fn() }))
vi.mock('@/features/custom-fields/services/custom-field-service', () => ({ getActiveCustomFields: async () => [] }))
vi.mock('@/features/garimpeiro/services/run-service', () => ({ bumpConsumption: mocks.bump, appendStep: mocks.steps, appendCandidate: vi.fn() }))
vi.mock('@/features/garimpeiro/services/settings-store', () => ({ loadGarimpeiroSettings: async () => ({ criterios: [], pontuacaoMinima: 50 }), activeCriteria: () => [] }))
vi.mock('@/features/garimpeiro/services/system-context', () => ({ garimpeiroCompanyContext: async () => ({ companyId: 'aaaaaaaaaaaaaaaaaaaaaaaa', company: { nome: 'Zaturno' } }) }))
vi.mock('@/lib/integrations/config', () => ({ getIntegration: async () => ({ values: {} }) }))

import { Types } from 'mongoose'
import { DEFAULT_GARIMPEIRO_FEATURE, type GarimpeiroFeatureSettings } from '@/features/ai/schemas'
import { executeGarimpeiroTurn } from '@/features/garimpeiro/engine/turn'
import type { AiModelChoice } from '@/lib/ai/fallback'

type Execute = (input: unknown, options: { toolCallId: string; messages: unknown[] }) => Promise<unknown>
interface Request {
  provider: AiModelChoice['provider']
  model: string
  fallbacks?: AiModelChoice[]
  tools: Record<string, { execute?: Execute }>
  onAttemptStart?: (choice: AiModelChoice, index: number) => void
  onFallback?: () => void
}

const SEARCH_TOOL = { id: 'google.google_search' }
const searchResults: unknown[] = []
const subcalls: string[] = []

/** O turno: cada tentativa (principal e reservas) busca uma vez; a principal "falha" quando há reserva. */
async function fakeGenerate(request: Request) {
  if (request.tools.web) {
    subcalls.push(request.provider)
    return { ok: true, text: '[{"titulo":"Bebidas Sul","url":"https://bebidassul.com.br","trecho":"Distribuidora"}]', sources: [{ url: 'https://bebidassul.com.br', titulo: 'Bebidas Sul' }] }
  }
  const choices = [{ provider: request.provider, model: request.model }, ...(request.fallbacks ?? [])]
  for (const [index, choice] of choices.entries()) {
    if (index > 0) request.onFallback?.()
    request.onAttemptStart?.(choice, index)
    searchResults.push(await request.tools.buscar_empresas_web!.execute!({ consulta: 'distribuidoras em Campinas', quantidade: 3 }, { toolCallId: `t${index}`, messages: [] }))
    if (index < choices.length - 1) continue
    await request.tools.encerrar_turno!.execute!({ resumo: 'Busquei distribuidoras' }, { toolCallId: 'fim', messages: [] })
  }
  return { ok: true, text: '', sources: [] }
}

const run = { _id: new Types.ObjectId(), companyId: new Types.ObjectId('aaaaaaaaaaaaaaaaaaaaaaaa') }
const feature = (over: Partial<GarimpeiroFeatureSettings>): GarimpeiroFeatureSettings => ({ ...DEFAULT_GARIMPEIRO_FEATURE, provider: 'openai', model: 'gpt-5', motorBusca: 'nativo', motoresReserva: [], ...over })

beforeEach(() => {
  vi.clearAllMocks()
  searchResults.length = 0
  subcalls.length = 0
  mocks.generate.mockImplementation(fakeGenerate)
  mocks.bump.mockResolvedValue(undefined)
  mocks.steps.mockResolvedValue(undefined)
  // Gemini tem busca nativa; OpenAI aqui não (só para o teste: a lib decide pelo provedor).
  mocks.nativeTools.mockImplementation(async (provider: string) => (provider === 'gemini' ? { busca: SEARCH_TOOL, leitura: null } : { busca: null, leitura: null }))
})

describe('turno com o motor Nativo (ZC-85)', () => {
  it('modelo sem busca nativa e sem reservas: termina "sem resultado", sem erro do agente', async () => {
    const outcome = await executeGarimpeiroTurn({ run, feature: feature({}), signal: new AbortController().signal })
    expect(outcome).toMatchObject({ resultado: 'sem_resultado', clientId: null })
    expect(outcome.erro).toBeUndefined()
    expect(searchResults).toEqual([{ erro: 'A busca na web falhou agora; tente outra consulta ou encerre o turno' }])
    expect(subcalls).toEqual([])
  })

  it('troca de modelo no meio: a busca usa o provedor da nova tentativa (o Nativo volta a valer)', async () => {
    const outcome = await executeGarimpeiroTurn({ run, feature: feature({ fallbacks: [{ provider: 'gemini', model: 'gemini-3-pro', variant: null }] }), signal: new AbortController().signal })
    expect(subcalls).toEqual(['gemini'])
    expect(searchResults[1]).toEqual({ resultados: [{ titulo: 'Bebidas Sul', url: 'https://bebidassul.com.br', trecho: 'Distribuidora' }] })
    expect(outcome).toMatchObject({ resultado: 'sem_resultado', resumo: 'Busquei distribuidoras' })
    expect(mocks.steps).toHaveBeenCalledWith(run._id, expect.objectContaining({ rotulo: 'Busca na web', detalhe: 'distribuidoras em Campinas · Nativo' }))
  })

  it('Exa.ai sem chave com o Nativo de reserva: a busca passa para a reserva', async () => {
    await executeGarimpeiroTurn({ run, feature: feature({ provider: 'gemini', model: 'gemini-3-pro', motorBusca: 'exa', motoresReserva: ['nativo'] }), signal: new AbortController().signal })
    expect(subcalls).toEqual(['gemini'])
    expect(searchResults[0]).toMatchObject({ resultados: [{ url: 'https://bebidassul.com.br' }] })
  })
})
