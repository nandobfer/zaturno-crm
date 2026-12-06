import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * ZC-85: turno Nativo de ponta a ponta, sem o Exa.ai, até o cadastro do cliente PJ e do lead. A montagem é a de produção
 * (turno, ferramentas, lista de motores, motor Nativo, `generateAi` e a AI SDK com a ferramenta REAL do provedor vinda
 * da lib); só a fronteira externa é simulada: o modelo do provedor (`MockLanguageModelV4`), a resposta HTTP do wa.me e
 * as gravações no banco.
 */

const mocks = vi.hoisted(() => ({
  doGenerate: vi.fn(),
  pinnedGet: vi.fn(),
  createClient: vi.fn(),
  createLead: vi.fn(),
  steps: vi.fn(),
}))

vi.mock('@/lib/ai/model', async (importOriginal) => {
  const { MockLanguageModelV4 } = await import('ai/test')
  return {
    ...(await importOriginal<typeof import('@/lib/ai/model')>()),
    prepareLanguageModel: async () => ({ model: new MockLanguageModelV4({ doGenerate: mocks.doGenerate }), apiKeyId: 'k', takeStepCost: () => null, dispose: async () => undefined }),
  }
})
vi.mock('@/lib/ai/usage', () => ({ recordAiUsage: vi.fn(async () => undefined) }))
vi.mock('@/lib/ai/pricing/record', () => ({ callCostFields: vi.fn(async () => ({})) }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/integrations/config', () => ({ getIntegration: async () => ({ values: {} }) }))
vi.mock('@/lib/web-search/direct/transport', async (importOriginal) => ({ ...(await importOriginal<object>()), pinnedGet: mocks.pinnedGet }))
vi.mock('@/features/garimpeiro/services/reason-service', () => ({ activeReasonRefs: async () => [], reasonExamples: async () => new Map(), reasonTexts: async () => new Map() }))
vi.mock('@/features/engramind/server/memory-context', () => ({ getMemoryContext: async () => ({ block: '' }) }))
vi.mock('@/features/engramind/server/memories', () => ({ agentClient: vi.fn(), createChannelMemory: vi.fn() }))
vi.mock('@/features/custom-fields/services/custom-field-service', () => ({ getActiveCustomFields: async () => [] }))
vi.mock('@/features/garimpeiro/services/run-service', () => ({ bumpConsumption: async () => undefined, appendStep: mocks.steps, appendCandidate: async () => undefined }))
vi.mock('@/features/garimpeiro/services/system-context', () => ({ garimpeiroCompanyContext: async () => ({ companyId: 'aaaaaaaaaaaaaaaaaaaaaaaa', company: { nome: 'Zaturno' } }) }))
vi.mock('@/features/garimpeiro/services/duplicates', () => ({ findDuplicate: async () => null }))
vi.mock('@/features/garimpeiro/services/plan', () => ({ reserveCompanyQuota: async () => ({ id: 'r1' }), releaseQuota: async () => undefined }))
vi.mock('@/features/clients/services/client-service', () => ({ createClient: mocks.createClient }))
vi.mock('@/features/clients/services/memory-service', () => ({ addMemory: async () => undefined }))
vi.mock('@/features/funnel/services/lead-creation-service', () => ({ createLead: mocks.createLead }))
vi.mock('@/features/users/services/company-members', () => ({ isCompanyMember: async () => false }))
vi.mock('@/lib/db/models/Branch', () => ({ Branch: { find: () => ({ select: () => ({ lean: async () => [] }) }) } }))
vi.mock('@/lib/db/models/GarimpeiroProspect', () => ({ GarimpeiroProspect: { updateOne: async () => ({}) } }))
vi.mock('@/lib/db/models/GarimpeiroRun', () => ({ GarimpeiroRun: { updateOne: async () => ({}) } }))
vi.mock('@/lib/db/models/GarimpeiroSettings', () => ({ GarimpeiroSettings: { updateOne: async () => ({}) } }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: async () => undefined }))

import { Types } from 'mongoose'
import { DEFAULT_GARIMPEIRO_FEATURE, type GarimpeiroFeatureSettings } from '@/features/ai/schemas'
import { CLIENT_DATA_FIELDS } from '@/features/garimpeiro/constants'
import { executeGarimpeiroTurn } from '@/features/garimpeiro/engine/turn'

const CRITERIO = new Types.ObjectId()
vi.mock('@/features/garimpeiro/services/settings-store', () => ({
  loadGarimpeiroSettings: async () => ({ criterios: [{ _id: CRITERIO, nome: 'Distribuidora', descricao: '', peso: 60, arquivado: false }], pontuacaoMinima: 50, colunaDestino: 'col-ia', responsavelId: null }),
  activeCriteria: (settings: { criterios: unknown[] }) => settings.criterios,
}))

type Prompt = Array<{ role: string; content?: unknown }>
type ToolDef = { type: string; name: string; id?: string }
const usage = { inputTokens: { total: 10, noCache: 10, cacheRead: undefined, cacheWrite: undefined }, outputTokens: { total: 5, text: 5, reasoning: undefined } }
const call = (toolName: string, input: unknown) => ({ content: [{ type: 'tool-call', toolCallId: `c-${toolName}`, toolName, input: JSON.stringify(input) }], finishReason: { unified: 'tool-calls', raw: undefined }, usage, warnings: [] })
const text = (value: string, extra: unknown[] = []) => ({ content: [...extra, { type: 'text', text: value }], finishReason: { unified: 'stop', raw: undefined }, usage, warnings: [] })

const dados = Object.fromEntries(CLIENT_DATA_FIELDS.map((campo) => [campo, null])) as Record<string, string | null>
const nativeToolIds: string[] = []
/** Fontes que o provedor devolve na busca nativa (o caso pode tirar todas). */
let searchSources: unknown[] = []

type SearchItem = { titulo: string; url: string; trecho: string }
type Page = { url: string; titulo: string; texto: string; erro?: string }
type ToolPart = { toolName?: string; output?: { value?: { resultados?: SearchItem[]; paginas?: Page[] } } }

const REDIRECT = 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/x'
const PHONE = /\(\d{2}\) \d{5}-\d{4}/

const toolParts = (prompt: Prompt) => prompt.filter((message) => message.role === 'tool').flatMap((message) => (message.content as ToolPart[]) ?? [])

/**
 * A candidata vem do histórico (como um modelo de verdade faria), nunca fixada: do trecho de `buscar_empresas_web`
 * quando ele traz o contato, ou da página aberta por `ler_paginas` (citação por redirecionamento, sem trecho).
 */
function candidateFrom(prompt: Prompt): { nome: string; site: string; whatsapp: string } | null {
  for (const part of toolParts(prompt)) {
    const first = part.toolName === 'buscar_empresas_web' ? part.output?.value?.resultados?.[0] : undefined
    const phone = first?.trecho.match(PHONE)?.[0]
    if (first && phone) return { nome: first.titulo, site: new URL(first.url).hostname, whatsapp: phone }
    const page = part.toolName === 'ler_paginas' ? part.output?.value?.paginas?.find((item) => !item.erro) : undefined
    const pagePhone = page?.texto.match(PHONE)?.[0]
    const site = page?.texto.match(/Site: (\S+)/)?.[1]
    if (page && pagePhone && site) return { nome: page.titulo, site, whatsapp: pagePhone }
  }
  return null
}

/** O provedor: chamadas separadas do motor Nativo (só a ferramenta nativa) e o roteiro do turno principal. */
function provider({ prompt, tools = [] }: { prompt: Prompt; tools?: ToolDef[] }) {
  const native = tools.find((tool) => tool.type === 'provider')
  if (native) {
    nativeToolIds.push(native.id!)
    if (native.id === 'google.google_search') return text('[{"titulo":"Bebidas Sul","url":"https://bebidassul.com.br","trecho":"Distribuidora de bebidas em Campinas, WhatsApp (31) 98423-1706"}]', searchSources)
    if (JSON.stringify(prompt).includes(REDIRECT)) {
      // Leitura comprovada pelo provedor (url_context com sucesso), transcrita pelo modelo.
      return {
        ...text(`[{"url":"${REDIRECT}","titulo":"Bebidas Sul","texto":"Distribuidora de bebidas em Campinas. Site: bebidassul.com.br. WhatsApp (31) 98423-1706"}]`),
        providerMetadata: { google: { urlContextMetadata: { urlMetadata: [{ retrievedUrl: REDIRECT, urlRetrievalStatus: 'URL_RETRIEVAL_STATUS_SUCCESS' }] } } },
      }
    }
    // Leitura sem comprovação do provedor: o texto do modelo não pode confirmar o WhatsApp.
    return text('[{"url":"https://wa.me/5531984231706","titulo":"WhatsApp","texto":"WhatsApp +55 31 98423-1706"}]')
  }
  const called = new Set(toolParts(prompt).map((part) => part.toolName))
  if (!called.has('buscar_empresas_web')) return call('buscar_empresas_web', { consulta: 'distribuidoras de bebidas em Campinas', quantidade: 3 })
  const candidata = candidateFrom(prompt)
  if (!candidata) {
    // Sem contato no trecho: abre a fonte citada; sem fonte ou sem contato na página, não há o que cadastrar.
    const fonte = toolParts(prompt).find((part) => part.toolName === 'buscar_empresas_web')?.output?.value?.resultados?.[0]
    if (fonte && !called.has('ler_paginas')) return call('ler_paginas', { urls: [fonte.url] })
    return called.has('encerrar_turno') ? text('fim') : call('encerrar_turno', { resumo: 'A busca não trouxe empresas' })
  }
  if (!called.has('verificar_whatsapp')) return call('verificar_whatsapp', { numero: candidata.whatsapp })
  if (!called.has('pontuar_candidata')) return call('pontuar_candidata', { nome: candidata.nome, site: candidata.site, resumo: 'Distribuidora de bebidas em Campinas com atendimento por WhatsApp', avaliacoes: [{ criterioId: String(CRITERIO), atende: true, justificativa: 'Distribuidora' }] })
  if (!called.has('cadastrar_empresa')) return call('cadastrar_empresa', { nome: candidata.nome, site: candidata.site, dados: { ...dados, nomeFantasia: candidata.nome, whatsapp: candidata.whatsapp }, dadosLivres: [], campos: [], memoriasFicha: ['Distribuidora de bebidas em Campinas'] })
  return called.has('encerrar_turno') ? text('fim') : call('encerrar_turno', { resumo: `Cadastrei a ${candidata.nome}` })
}

const waPage = (body: string) => ({ status: 200, headers: { 'content-type': 'text/html' }, body: (async function* () { yield Buffer.from(body) })(), destroy: () => undefined })
const run = { _id: new Types.ObjectId(), companyId: new Types.ObjectId('aaaaaaaaaaaaaaaaaaaaaaaa') }
const feature: GarimpeiroFeatureSettings = { ...DEFAULT_GARIMPEIRO_FEATURE, enabled: true, provider: 'gemini', model: 'gemini-3-pro', motorBusca: 'nativo', motoresReserva: [] }

beforeEach(() => {
  vi.clearAllMocks()
  nativeToolIds.length = 0
  searchSources = [{ type: 'source', sourceType: 'url', id: 's1', url: 'https://bebidassul.com.br', title: 'Bebidas Sul' }]
  mocks.doGenerate.mockImplementation(async (options: { prompt: Prompt; tools?: ToolDef[] }) => provider(options))
  mocks.createClient.mockResolvedValue({ id: 'cccccccccccccccccccccccc' })
  mocks.createLead.mockResolvedValue({ lead: { _id: new Types.ObjectId('dddddddddddddddddddddddd') } })
  mocks.steps.mockResolvedValue(undefined)
})

describe('turno Nativo at\u00e9 o cadastro (ZC-85)', () => {
  it('sem o Exa.ai: busca nativa do provedor, WhatsApp conferido na p\u00e1gina real e cliente PJ + lead criados', async () => {
    mocks.pinnedGet.mockResolvedValue(waPage('<html><head><title>Conversar com +55 31 98423-1706 no WhatsApp</title></head><body>WhatsApp</body></html>'))
    const outcome = await executeGarimpeiroTurn({ run, feature, signal: new AbortController().signal })
    expect(outcome).toMatchObject({ resultado: 'entregue', clientId: 'cccccccccccccccccccccccc', leadId: 'dddddddddddddddddddddddd' })
    expect(nativeToolIds).toEqual(['google.google_search', 'google.url_context'])
    expect(String(mocks.pinnedGet.mock.calls[0]![0])).toBe('https://wa.me/5531984231706')
    expect(mocks.createClient).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ tipoPessoa: 'pj', nomeFantasia: 'Bebidas Sul', contatos: [expect.objectContaining({ celular: '5531984231706' })] }), expect.anything())
    expect(mocks.createLead).toHaveBeenCalledWith(expect.objectContaining({ etapa: 'col-ia', origem: 'garimpeiro' }))
  })

  it('a p\u00e1gina real n\u00e3o confirma o n\u00famero: o texto escrito pelo modelo n\u00e3o libera o cadastro', async () => {
    mocks.pinnedGet.mockResolvedValue(waPage('<html><body>Link inv\u00e1lido</body></html>'))
    const outcome = await executeGarimpeiroTurn({ run, feature, signal: new AbortController().signal })
    expect(outcome.resultado).not.toBe('entregue')
    expect(mocks.createClient).not.toHaveBeenCalled()
    expect(mocks.createLead).not.toHaveBeenCalled()
  })

  it('Gemini cita a empresa por redirecionamento: o turno abre a fonte, tira o contato da página lida e cadastra', async () => {
    searchSources = [{ type: 'source', sourceType: 'url', id: 's1', url: REDIRECT, title: 'bebidassul.com.br' }]
    mocks.pinnedGet.mockResolvedValue(waPage('<html><head><title>Conversar com +55 31 98423-1706 no WhatsApp</title></head></html>'))
    const outcome = await executeGarimpeiroTurn({ run, feature, signal: new AbortController().signal })
    expect(outcome).toMatchObject({ resultado: 'entregue', clientId: 'cccccccccccccccccccccccc', leadId: 'dddddddddddddddddddddddd' })
    expect(nativeToolIds).toEqual(['google.google_search', 'google.url_context', 'google.url_context'])
    expect(mocks.steps).toHaveBeenCalledWith(run._id, expect.objectContaining({ rotulo: 'Leitura de páginas', detalhe: `${REDIRECT} · Nativo` }))
    expect(mocks.pinnedGet.mock.calls.map((args) => String(args[0]))).toEqual(['https://wa.me/5531984231706'])
    expect(mocks.createClient).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ nomeFantasia: 'Bebidas Sul', contatos: [expect.objectContaining({ celular: '5531984231706' })] }), expect.anything())
    expect(mocks.createLead).toHaveBeenCalledWith(expect.objectContaining({ etapa: 'col-ia', origem: 'garimpeiro' }))
  })

  it('a busca nativa sem fontes não devolve a empresa: nada é cadastrado', async () => {
    searchSources = []
    mocks.pinnedGet.mockResolvedValue(waPage('<html><head><title>Conversar com +55 31 98423-1706 no WhatsApp</title></head></html>'))
    const outcome = await executeGarimpeiroTurn({ run, feature, signal: new AbortController().signal })
    expect(outcome).toMatchObject({ resultado: 'sem_resultado', clientId: null })
    expect(mocks.pinnedGet).not.toHaveBeenCalled()
    expect(mocks.createClient).not.toHaveBeenCalled()
  })
})
