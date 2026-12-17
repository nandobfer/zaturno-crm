import { createHash } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest'
import { z } from 'zod'

/**
 * ZC-84: turno real do Agente Assistente até o HTTP do provedor customizado. Reais: o runner, o `streamText` da AI SDK
 * (sem `onError`), o `prepareLanguageModel` com a inicialização de IA do CRM (`iaReady` → `@/lib/integrations/runtime`
 * → `configureIaServer`) e o `prepareModel` da biblioteca. Simulados: a persistência (sessão, mensagens, cadastro do
 * provedor) e o `fetch` do provedor. Confere o SHA-256 da empresa no corpo e que a recusa que ecoa o hash não chega ao
 * `console.error`, aos logs, ao stream exibido nem à mensagem gravada.
 */

const USER = '999999999999999999999999'
const SESSION = 'dddddddddddddddddddddddd'
const COMPANY = 'aaaaaaaaaaaaaaaaaaaaaaaa'

type ProviderDoc = { slug: string; name: string; baseUrl: string; manualModels: unknown[]; extraBodyJson: string | null; endUserId: { enabled: boolean; field: string }; fallbackEndUserId?: string; createdAt: Date; updatedAt: Date }

const mocks = vi.hoisted(() => ({
  logs: [] as unknown[],
  created: [] as Array<Record<string, unknown>>,
  updates: [] as unknown[],
  usage: vi.fn(),
  doc: null as unknown as ProviderDoc,
}))

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/logger', () => {
  const push = (level: string) => (obj: unknown, msg?: string) => void mocks.logs.push({ level, obj, msg })
  const log = { info: push('info'), warn: push('warn'), error: push('error'), debug: push('debug') }
  return { logger: log, loggerFor: () => log }
})
vi.mock('@/lib/pusher/server', () => ({ pusher: { trigger: vi.fn() }, isPusherServerConfigured: () => false }))
// Inicialização de IA do CRM real; só o cadastro dos customizados sai do banco (o resto dos modelos é o do CRM).
vi.mock('@/lib/integrations/ia-models', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/lib/integrations/ia-models')>()
  const chain = <T,>(value: () => T) => ({ sort: () => chain(value), lean: async () => value() })
  const AiCustomProvider = {
    find: () => chain(() => [mocks.doc]),
    findOne: () => chain(() => mocks.doc),
    updateOne: async () => undefined,
  }
  return { ...original, ZATURNO_IA_MODELS: { ...original.ZATURNO_IA_MODELS, AiCustomProvider } }
})
vi.mock('@/lib/auth/server', async () => {
  const { buildAuthContext } = await import('@/lib/auth/context')
  const { makeUser } = await import('../../helpers/auth')
  return { getAuthContext: async () => buildAuthContext(makeUser(['admin'])), findActiveCompanyBySlug: async () => null }
})
vi.mock('@/lib/ai/usage', () => ({ recordAiUsage: mocks.usage }))
vi.mock('@/lib/ai/pricing/record', () => ({ callCostFields: vi.fn(async () => ({})) }))
vi.mock('@/features/ai/server/settings', () => ({
  loadAiFeature: async () => ({ settings: { enabled: true, provider: 'custom-kado', model: 'kado-1', variant: null, temperature: null, maxOutputTokens: null, instructions: 'x', displayName: 'Agente Titania', fallbacks: [], disabledTools: [], confirmationOverrides: {}, title: { provider: null, model: null, variant: null }, titleInstructions: 'x', toolLoading: 'full' } }),
  availabilityOf: async () => ({ available: true, reason: null }),
}))
vi.mock('@/features/assistant/server/confirmations', () => ({ requestConfirmation: vi.fn() }))
vi.mock('@/features/assistant/server/memory', () => ({ assistantMemoryContext: async () => ({ block: '', source: 'none', cachedAt: null, reason: null }) }))
vi.mock('@/features/assistant/server/titler', () => ({ refreshSessionTitle: vi.fn(async () => undefined) }))
vi.mock('@/features/assistant/server/sessions', () => ({
  publishSessionUpdated: vi.fn(),
  toMessageDto: (doc: { _id: unknown; text: string }) => ({ id: String(doc._id), text: doc.text }),
  toSessionDto: (doc: { _id: unknown }) => ({ id: String(doc._id) }),
}))
vi.mock('@/features/assistant/server/turn-tools', () => ({
  principalOf: () => ({ canal: 'assistente', authId: 'auth-1', userId: USER, sessaoId: SESSION }),
  scopedAuthFor: async (auth: unknown) => auth,
  appToolsFor: () => [{ name: 'produtos_listar', title: 'p', label: 'p', group: 'produtos', risk: 'read', description: 'p', confirms: false, modelInput: z.object({}), run: async () => ({ ok: true, code: null, text: '{}' }) }],
  memoryToolsFor: () => [],
  skillToolsFor: async () => ({ catalog: [], tools: [] }),
  mcpToolsFor: async () => ({ tools: [], origins: new Map(), close: async () => undefined }),
}))
vi.mock('@/features/assistant/server/screen-tools', () => ({ screenToolsFor: () => [] }))
vi.mock('@/lib/db/models/Assistant', () => ({
  AssistantSession: {
    findOneAndUpdate: () => ({ lean: async () => ({ _id: SESSION, summary: '', nextSeq: 0, stopRequestedAt: null }) }),
    exists: async () => ({ _id: SESSION }),
    updateOne: async (_filter: unknown, update: unknown) => void mocks.updates.push(update),
    findById: () => ({ lean: async () => ({ _id: SESSION }) }),
  },
  AssistantMessage: {
    find: () => ({ sort: () => ({ select: () => ({ lean: async () => mocks.created.map((doc) => ({ role: doc.role, modelMessages: doc.modelMessages })) }) }) }),
    create: async (doc: Record<string, unknown>) => {
      mocks.created.push(doc)
      return { toObject: () => ({ ...doc, _id: doc._id ?? 'user-msg' }) }
    },
  },
}))

import { invalidateCustomProviders } from '@nandobfer/integracoes/modules/integrations/ia/custom/server'
import { startTurn } from '@/features/assistant/server/runner'

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex')
const state = { bodies: [] as Array<Record<string, unknown>>, respond: null as null | (() => Response) }
// Spy próprio (o do setup só existe sem DEBUG); com DEBUG=1 o log continua saindo.
let consoleError: MockInstance<typeof console.error>

function sse(text: string): Response {
  const chunks = [
    { id: 'c1', object: 'chat.completion.chunk', created: 1, model: 'kado-1', choices: [{ index: 0, delta: { role: 'assistant', content: text }, finish_reason: null }] },
    { id: 'c1', object: 'chat.completion.chunk', created: 1, model: 'kado-1', choices: [{ index: 0, delta: {}, finish_reason: 'stop' }], usage: { prompt_tokens: 3, completion_tokens: 1, total_tokens: 4 } },
  ]
  const body = chunks.map((chunk) => `data: ${JSON.stringify(chunk)}\n\n`).join('') + 'data: [DONE]\n\n'
  return new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } })
}

async function runTurn(companyId: string | null) {
  const stream = await startTurn({ identity: { userId: USER, authId: 'auth-1', sessionId: SESSION, displayName: '', companySlug: null, companyId }, text: 'Oi', kind: 'message' } as Parameters<typeof startTurn>[0])
  const reader = stream.getReader()
  const decoder = new TextDecoder()
  let raw = ''
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    raw += decoder.decode(value)
  }
  return raw
}

beforeAll(() => {
  consoleError = vi.spyOn(console, 'error')
  if (!process.env.DEBUG) consoleError.mockImplementation(() => {})
  vi.stubGlobal('fetch', async (_url: string, init: { body?: string }) => {
    state.bodies.push(JSON.parse(init.body ?? '{}') as Record<string, unknown>)
    return state.respond ? state.respond() : sse('Olá')
  })
})

afterAll(() => {
  vi.unstubAllGlobals()
  consoleError.mockRestore()
})

beforeEach(() => {
  consoleError.mockClear()
  mocks.logs = []
  mocks.created = []
  mocks.updates = []
  state.bodies = []
  state.respond = null
  invalidateCustomProviders()
  mocks.doc = { slug: 'kado', name: 'Kado', baseUrl: 'https://api.kado.test/v1', manualModels: [{ id: 'kado-1' }], extraBodyJson: null, endUserId: { enabled: true, field: 'safety_identifier' }, fallbackEndUserId: '11111111-2222-4333-8444-555555555555', createdAt: new Date(0), updatedAt: new Date(0) }
})

describe('turno do Assistente até o HTTP do provedor customizado (ZC-84)', () => {
  it('o corpo do stream leva o SHA-256 da empresa do turno', async () => {
    const raw = await runTurn(COMPANY)
    expect(raw).toContain('Olá')
    expect(state.bodies).toHaveLength(1)
    expect(state.bodies[0]).toMatchObject({ stream: true, safety_identifier: sha256(COMPANY) })
    expect(JSON.stringify(state.bodies)).not.toContain(COMPANY)
  })

  it('recusa HTTP 400 que ecoa o hash no corpo e nos cabeçalhos: nada dele no console.error, nos logs, no stream nem na mensagem gravada', async () => {
    const hash = sha256(COMPANY)
    state.respond = () => new Response(JSON.stringify({ error: { message: `safety_identifier ${hash} recusado` } }), { status: 400, headers: { 'content-type': 'application/json', 'x-echo': hash, 'retry-after': hash } })
    expectHashKeptOut(hash, await runTurn(COMPANY))
  })

  it('HTTP 200 com evento de erro no meio do stream que ecoa o hash: o erro chega ao tratador e o hash fica de fora das mesmas saídas', async () => {
    const hash = sha256(COMPANY)
    state.respond = () => new Response(`data: ${JSON.stringify({ error: { message: `safety_identifier ${hash} recusado`, type: 'invalid_request_error', code: hash } })}\n\n`, { status: 200, headers: { 'content-type': 'text/event-stream', 'x-echo': hash } })
    const raw = await runTurn(COMPANY)
    expectHashKeptOut(hash, raw)
    // O turno terminou em erro (a parte `error` do stream chegou ao runner), não com uma resposta.
    expect(mocks.created.find((doc) => doc.role === 'assistant')).toMatchObject({ status: 'error' })
  })
})

function expectHashKeptOut(hash: string, raw: string) {
  expect(state.bodies[0]!.safety_identifier).toBe(hash)
  expect(mocks.created.find((doc) => doc.role === 'assistant')).toBeTruthy()
  // O `streamText` sem `onError` registra o erro do provedor no console: o caminho é exercitado.
  expect(consoleError).toHaveBeenCalled()
  const consoleErrors = consoleError.mock.calls.map((args) => args.map((arg) => (arg instanceof Error ? `${arg.message} ${arg.stack} ${JSON.stringify(arg)}` : JSON.stringify(arg) ?? String(arg))).join(' ')).join('\n')
  expect(consoleErrors).not.toContain(hash)
  expect(JSON.stringify(mocks.logs, (_key, value: unknown) => (value instanceof Error ? { message: value.message, stack: value.stack, ...value } : value))).not.toContain(hash)
  expect(raw).not.toContain(hash)
  expect(JSON.stringify(mocks.created)).not.toContain(hash)
  expect(JSON.stringify(mocks.updates)).not.toContain(hash)
  expect(JSON.stringify(mocks.usage.mock.calls)).not.toContain(hash)
}
