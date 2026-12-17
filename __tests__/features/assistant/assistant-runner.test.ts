import { beforeEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'

/**
 * Turno do assistente (`startTurn`/`executeTurn`) com a AI SDK simulada: interceptação das ferramentas que pedem
 * confirmação, reserva só antes de emitir, interrupção gravando o parcial e o turno concorrente (409).
 */

const USER = '999999999999999999999999'
const SESSION = 'dddddddddddddddddddddddd'

type Part = Record<string, unknown>
type Script = (args: { tools: Record<string, { execute: (input: unknown, options: { toolCallId: string }) => Promise<unknown> }>; abortSignal: AbortSignal; model: string; callStart: () => void }) => AsyncGenerator<Part>

const mocks = vi.hoisted(() => ({
  script: null as unknown as Script,
  claimed: true,
  created: [] as Array<Record<string, unknown>>,
  sessionUpdates: [] as Array<Record<string, unknown>>,
  requestConfirmation: vi.fn(async () => ({ actionId: 'act-1', summary: 'Excluir produto: Caneta', status: 'pending' })),
  run: vi.fn(async () => ({ ok: true, code: null, text: '{"ok":true}' })),
  usage: vi.fn(),
  costFields: vi.fn(async () => ({ listCost: { usd: 0.02, source: 'models.dev', price: null, estimated: false, missingReason: null }, tokenDetails: { noCache: 10, cacheRead: 0, cacheWrite: 0, output: 2, reasoning: null }, billing: null })),
  fallbacks: [] as Array<{ provider: string; model: string; variant: null }>,
  takeStepCost: null as null | ((providerMetadata: unknown) => { costUsd: number | null; billing: null } | null),
  extraTools: [] as Array<{ name: string; modelInput: unknown; group?: string }>,
  toolLoading: 'full' as 'full' | 'dynamic',
  session: {} as Record<string, unknown>,
  prepareStep: undefined as unknown,
  instructions: '',
  toolNames: [] as string[],
  memoryCalls: 0,
  memoryBlock: '',
  memorySource: 'live' as 'live' | 'cache' | 'none',
  segredos: undefined as string[] | undefined,
  logInfo: vi.fn(),
  brokenSchema: null as unknown,
  logError: vi.fn(),
  messages: [] as unknown[],
  screenTool: false,
  stopRequestedAt: null as Date | null,
  timeoutMs: 240_000,
  graceMs: 3_000,
  prepareCalls: [] as unknown[][],
  budget: 400_000,
}))

vi.mock('@/features/assistant/constants', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/features/assistant/constants')>()
  return {
    ...original,
    get ASSISTANT_TURN_TIMEOUT_MS() {
      return mocks.timeoutMs
    },
    get ASSISTANT_ABORT_GRACE_MS() {
      return mocks.graceMs
    },
    get ASSISTANT_HISTORY_CHAR_BUDGET() {
      return mocks.budget
    },
  }
})

vi.mock('ai', async (importOriginal) => {
  const original = await importOriginal<typeof import('ai')>()
  return {
    ...original,
    streamText: (options: { tools: Record<string, unknown>; abortSignal: AbortSignal; model: string; messages: unknown[]; prepareStep?: unknown; instructions: string; onLanguageModelCallStart?: () => void }) => {
      mocks.messages = options.messages
      mocks.prepareStep = options.prepareStep
      mocks.instructions = options.instructions
      mocks.toolNames = Object.keys(options.tools)
      const stream = mocks.script({ tools: options.tools as never, abortSignal: options.abortSignal, model: options.model, callStart: () => options.onLanguageModelCallStart?.() })
      return { fullStream: stream, responseMessages: Promise.resolve([{ role: 'assistant', content: 'ok' }]), steps: Promise.resolve([{ providerMetadata: { gateway: { cost: '0.0123' } } }]) }
    },
  }
})
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: mocks.logInfo, warn: vi.fn(), error: mocks.logError }) }))
vi.mock('@/features/mcp/tool-json-schema', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/features/mcp/tool-json-schema')>()
  return {
    toolJsonSchema: (schema: Parameters<typeof original.toolJsonSchema>[0]) => {
      if (schema === mocks.brokenSchema) throw new Error('schema sem conversão')
      return original.toolJsonSchema(schema)
    },
  }
})
vi.mock('@/lib/auth/server', async () => {
  const { buildAuthContext } = await import('@/lib/auth/context')
  const { makeUser } = await import('../../helpers/auth')
  return { getAuthContext: async () => buildAuthContext(makeUser(['admin'])), findActiveCompanyBySlug: async (slug: string | null) => (slug ? { nome: `Empresa ${slug}`, slug } : null) }
})
vi.mock('@/lib/ai/usage', () => ({ recordAiUsage: mocks.usage }))
vi.mock('@/lib/ai/pricing/record', () => ({ callCostFields: mocks.costFields }))
vi.mock('@/lib/ai/model', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/ai/model')>()),
  prepareLanguageModel: async (...args: unknown[]) => {
    mocks.prepareCalls.push(args)
    return { model: args[1], providerOptions: {}, reasoning: null, apiKeyId: null, takeStepCost: (metadata: unknown) => mocks.takeStepCost?.(metadata) ?? null, dispose: async () => undefined }
  },
}))
vi.mock('@/features/ai/server/settings', () => ({
  loadAiFeature: async () => ({ settings: { enabled: true, provider: 'openai', model: 'principal', variant: null, temperature: null, maxOutputTokens: null, instructions: 'x', displayName: 'Agente Titania', fallbacks: mocks.fallbacks, disabledTools: [], confirmationOverrides: {}, title: { provider: null, model: null, variant: null }, titleInstructions: 'x', toolLoading: mocks.toolLoading } }),
  availabilityOf: async () => ({ available: true, reason: null }),
}))
vi.mock('@/features/assistant/server/confirmations', () => ({ requestConfirmation: mocks.requestConfirmation }))
vi.mock('@/features/assistant/server/memory', () => ({
  assistantMemoryContext: async () => {
    mocks.memoryCalls++
    return mocks.memorySource === 'none' ? { block: '', source: 'none', cachedAt: null, reason: 'fora do ar' } : { block: mocks.memoryBlock, source: mocks.memorySource, cachedAt: null, reason: null }
  },
}))
vi.mock('@/features/assistant/server/titler', () => ({ refreshSessionTitle: vi.fn(async () => undefined) }))
vi.mock('@/features/assistant/server/sessions', () => ({
  publishSessionUpdated: vi.fn(),
  toMessageDto: (doc: { _id: unknown; text: string; clientMessageId?: string | null }) => ({ id: String(doc._id), text: doc.text, clientMessageId: doc.clientMessageId ?? null }),
  toSessionDto: (doc: { _id: unknown }) => ({ id: String(doc._id) }),
}))
vi.mock('@/features/assistant/server/turn-tools', () => {
  const tool = (name: string, confirms: boolean) => ({ name, title: name, label: `Passo ${name}`, group: 'produtos', risk: confirms ? 'destructive' : 'read', description: name, confirms, modelInput: z.object({ id: z.string().optional() }), ...(mocks.segredos ? { segredos: mocks.segredos } : {}), run: mocks.run })
  return {
    // Usados pelas meta-ferramentas do modo sob demanda (`dynamic-tools.ts`).
    ownTool: (name: string, _overrides: unknown, modelInput: unknown, run: unknown) => ({ name, title: name, label: 'Procurando o recurso certo', group: 'ferramentas', risk: 'read', description: name, confirms: false, modelInput, run }),
    json: (value: unknown) => ({ ok: true, code: null, text: JSON.stringify(value) }),
    fail: (code: string, message: string) => ({ ok: false, code, text: `${code}: ${message}` }),
    principalOf: () => ({ canal: 'assistente', authId: 'auth-1', userId: USER, sessaoId: SESSION }),
    scopedAuthFor: async (auth: unknown) => auth,
    appToolsFor: () => [tool('produtos_excluir', true), tool('produtos_listar', false), ...mocks.extraTools.map((extra) => ({ ...tool(extra.name, false), modelInput: extra.modelInput, ...(extra.group ? { group: extra.group } : {}) }))],
    memoryToolsFor: () => [],
    skillToolsFor: async () => ({ catalog: [], tools: [] }),
    mcpToolsFor: async () => ({ tools: [], origins: new Map(), servers: [], connections: () => 0, close: async () => undefined }),
  }
})
// Ferramentas da tela (ZC-24) têm teste próprio (assistant-highlight).
vi.mock('@/features/assistant/server/screen-tools', () => ({
  screenToolsFor: (_settings: unknown, _identity: unknown, _tela: unknown, onAction: (action: unknown) => void) =>
    mocks.screenTool
      ? [{ name: 'tela_destacar', title: 'Destacar', label: 'Mostrando na tela', group: 'tela', risk: 'read', description: 'd', confirms: false, modelInput: z.object({}), run: async () => { onAction({ kind: 'highlight', alvos: ['dashboard.filtros'], legenda: 'Aqui' }); return { ok: true, code: null, text: '{}' } } }]
      : [],
}))
vi.mock('@/lib/db/models/Assistant', () => ({
  AssistantSession: {
    // Reserva da conversa e batimento do turno (que lê o "Parar" pedido em outra instância).
    findOneAndUpdate: () => ({ lean: async () => (mocks.claimed ? { _id: SESSION, summary: '', nextSeq: mocks.created.length, stopRequestedAt: mocks.stopRequestedAt, ...mocks.session } : null) }),
    exists: async () => ({ _id: SESSION }),
    updateOne: async (_filter: unknown, update: Record<string, unknown>) => {
      mocks.sessionUpdates.push(update)
      // O que a sessão guarda entre turnos (corte do histórico e estado das instruções) volta na próxima reserva.
      const set = (update.$set ?? {}) as Record<string, unknown>
      for (const key of ['historyCut', 'promptState']) if (key in set) mocks.session[key] = set[key]
    },
    findById: () => ({ lean: async () => ({ _id: SESSION }) }),
  },
  AssistantMessage: {
    // Histórico = o que o turno já gravou (a mensagem da pessoa), como no banco.
    find: () => ({ sort: () => ({ select: () => ({ lean: async () => mocks.created.map((doc) => ({ seq: doc.seq, role: doc.role, modelMessages: doc.modelMessages })) }) }) }),
    create: async (doc: Record<string, unknown>) => {
      mocks.created.push(doc)
      return { toObject: () => ({ ...doc, _id: doc._id ?? 'user-msg' }) }
    },
  },
}))

import { asSchema } from 'ai'
import { startTurn } from '@/features/assistant/server/runner'
import { abortTurn, hasLiveTurn } from '@/features/assistant/server/turn-hub'
import { refreshSessionTitle } from '@/features/assistant/server/titler'

const identity = { userId: USER, authId: 'auth-1', sessionId: SESSION, displayName: '', companySlug: null, companyId: null }

async function runTurn(options: { tela?: Record<string, unknown>; clientMessageId?: string; identity?: typeof identity | (Omit<typeof identity, 'companyId'> & { companyId: string | null }) } = {}) {
  const stream = await startTurn({ identity: options.identity ?? identity, text: 'Oi', kind: 'message', ...(options.tela ? { tela: options.tela } : {}), ...(options.clientMessageId ? { clientMessageId: options.clientMessageId } : {}) } as Parameters<typeof startTurn>[0])
  const reader = stream.getReader()
  const lines: Array<Record<string, unknown>> = []
  const decoder = new TextDecoder()
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    for (const line of decoder.decode(value).split('\n').filter(Boolean)) lines.push(JSON.parse(line))
  }
  const assistant = mocks.created.filter((doc) => doc.role === 'assistant').at(-1)!
  return { lines, assistant }
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.claimed = true
  mocks.created = []
  mocks.sessionUpdates = []
  mocks.fallbacks = []
  mocks.takeStepCost = null
  mocks.extraTools = []
  mocks.brokenSchema = null
  mocks.screenTool = false
  mocks.messages = []
  mocks.stopRequestedAt = null
  mocks.timeoutMs = 240_000
  mocks.graceMs = 3_000
  mocks.prepareCalls = []
  mocks.toolLoading = 'full'
  mocks.session = {}
  mocks.prepareStep = undefined
  mocks.instructions = ''
  mocks.toolNames = []
  mocks.memoryCalls = 0
  mocks.memoryBlock = ''
  mocks.memorySource = 'live'
  mocks.segredos = undefined
  mocks.budget = 400_000
})

describe('turno do Agente Assistente', () => {
  it('ZC-84: a empresa da conversa é o usuário final da IA; a mesma empresa em sessões e usuários diferentes manda o mesmo id', async () => {
    mocks.script = async function* () {
      yield { type: 'text-delta', text: 'Olá' }
      yield { type: 'finish', totalUsage: {} }
    }
    const COMPANY = 'AAAAAAAAAAAAAAAAAAAAAAAA'
    await runTurn({ identity: { ...identity, companyId: COMPANY } })
    await runTurn({ identity: { ...identity, userId: '888888888888888888888888', sessionId: 'eeeeeeeeeeeeeeeeeeeeeeee', companyId: COMPANY } })
    await runTurn({ identity: { ...identity, companyId: 'bbbbbbbbbbbbbbbbbbbbbbbb' } })
    const endUsers = mocks.prepareCalls.map((call) => call[4])
    expect(endUsers).toEqual(['aaaaaaaaaaaaaaaaaaaaaaaa', 'aaaaaaaaaaaaaaaaaaaaaaaa', 'bbbbbbbbbbbbbbbbbbbbbbbb'])
    // O título usa a empresa do turno (a mesma da resposta), não a da criação da conversa.
    expect(vi.mocked(refreshSessionTitle).mock.calls.map((call) => call[2])).toEqual([COMPANY, COMPANY, 'bbbbbbbbbbbbbbbbbbbbbbbb'])
  })

  it('ZC-84: sem empresa (painel da plataforma), não informa o usuário final', async () => {
    mocks.script = async function* () {
      yield { type: 'text-delta', text: 'Olá' }
      yield { type: 'finish', totalUsage: {} }
    }
    await runTurn()
    expect(mocks.prepareCalls).toHaveLength(1)
    expect(mocks.prepareCalls[0]![4]).toBeUndefined()
  })

  it('ferramenta que pede confirmação NÃO executa: grava a ação pendente e o passo leva a confirmação', async () => {
    mocks.script = async function* ({ tools }) {
      yield { type: 'tool-call', toolCallId: 'c1', toolName: 'produtos_excluir', input: { id: 'x' } }
      const output = await tools.produtos_excluir!.execute({ id: 'x' }, { toolCallId: 'c1' })
      expect(output).toMatchObject({ status: 'confirmation_required' })
      yield { type: 'tool-result', toolCallId: 'c1', output }
      yield { type: 'text-delta', text: 'Confirme no botão.' }
      yield { type: 'finish', totalUsage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 } }
    }
    const { lines, assistant } = await runTurn()
    expect(mocks.requestConfirmation).toHaveBeenCalledTimes(1)
    expect(mocks.run).not.toHaveBeenCalled()
    expect(lines.find((line) => line.type === 'step-end')).toMatchObject({ confirmation: { actionId: 'act-1', status: 'pending' } })
    expect(assistant.status).toBe('complete')
    expect(mocks.sessionUpdates.at(-1)).toMatchObject({ $set: { status: 'awaiting_confirmation' } })
  })

  it('regressão ZC-25: grava o clientMessageId da mensagem da pessoa e o devolve na linha user-message', async () => {
    mocks.script = async function* () {
      yield { type: 'text-delta', text: 'Olá' }
      yield { type: 'finish', totalUsage: {} }
    }
    const { lines } = await runTurn({ clientMessageId: 'client-0001' })
    expect(mocks.created.find((doc) => doc.role === 'user')).toMatchObject({ text: 'Oi', clientMessageId: 'client-0001' })
    expect(lines[0]).toMatchObject({ type: 'user-message', message: { clientMessageId: 'client-0001' } })
  })

  it('ferramenta sem confirmação executa direto', async () => {
    mocks.script = async function* ({ tools }) {
      const output = await tools.produtos_listar!.execute({}, { toolCallId: 'c2' })
      yield { type: 'tool-call', toolCallId: 'c2', toolName: 'produtos_listar', input: {} }
      yield { type: 'tool-result', toolCallId: 'c2', output }
      yield { type: 'finish', totalUsage: {} }
    }
    await runTurn()
    expect(mocks.run).toHaveBeenCalledTimes(1)
    expect(mocks.requestConfirmation).not.toHaveBeenCalled()
  })

  it('falha do provedor antes de emitir: a reserva assume', async () => {
    mocks.fallbacks = [{ provider: 'anthropic', model: 'reserva', variant: null }]
    mocks.script = async function* ({ model }) {
      if (model === 'principal') {
        yield { type: 'error', error: Object.assign(new Error('fora do ar'), { statusCode: 503 }) }
        return
      }
      yield { type: 'text-delta', text: 'Resposta da reserva' }
      yield { type: 'finish', totalUsage: {} }
    }
    const { assistant } = await runTurn()
    expect(assistant).toMatchObject({ status: 'complete', text: 'Resposta da reserva', model: 'anthropic/reserva' })
    expect(mocks.usage).toHaveBeenCalledTimes(2)
  })

  it('lista de reservas: o 1º item falha antes de emitir e o 2º assume; item sem ferramentas fica de fora', async () => {
    mocks.fallbacks = [{ provider: 'anthropic', model: 'reserva-1', variant: null }, { provider: 'jev', model: 'sem-ferramentas', variant: null }, { provider: 'gemini', model: 'reserva-2', variant: null }]
    const models: string[] = []
    mocks.script = async function* ({ model }) {
      models.push(model)
      if (model !== 'reserva-2') {
        yield { type: 'error', error: Object.assign(new Error('fora do ar'), { statusCode: 503 }) }
        return
      }
      yield { type: 'text-delta', text: 'Resposta da 2ª reserva' }
      yield { type: 'finish', totalUsage: {} }
    }
    const { assistant } = await runTurn()
    expect(models).toEqual(['principal', 'reserva-1', 'reserva-2'])
    expect(assistant).toMatchObject({ status: 'complete', text: 'Resposta da 2ª reserva', model: 'gemini/reserva-2' })
    expect(mocks.usage.mock.calls.map((call) => (call[0] as { fallback: boolean }).fallback)).toEqual([false, true, true])
  })

  it('custo real informado pelo provedor (Vercel AI Gateway) vai para o registro de consumo', async () => {
    mocks.takeStepCost = () => ({ costUsd: 0.0123, billing: null })
    mocks.script = async function* () {
      yield { type: 'text-delta', text: 'Ok' }
      yield { type: 'finish', totalUsage: {} }
    }
    await runTurn()
    expect(mocks.usage).toHaveBeenCalledWith(expect.objectContaining({ ok: true, costUsd: 0.0123 }))
  })

  it('ZC-63: custo de tabela e tokens separados da tentativa vão ao registro, do modelo que atendeu', async () => {
    mocks.fallbacks = [{ provider: 'gemini', model: 'reserva-1', variant: null }]
    mocks.script = async function* ({ model }) {
      if (model === 'principal') {
        yield { type: 'error', error: Object.assign(new Error('fora'), { statusCode: 503 }) }
        return
      }
      yield { type: 'text-delta', text: 'Ok' }
      yield { type: 'finish', totalUsage: { inputTokens: 10, outputTokens: 2, totalTokens: 12 } }
    }
    await runTurn()
    const ok = mocks.usage.mock.calls.map((call) => call[0] as Record<string, unknown>).find((record) => record.ok)!
    expect(ok).toMatchObject({ model: 'reserva-1', listCost: { usd: 0.02 }, tokenDetails: { noCache: 10 }, startedAt: expect.any(Date) })
    expect(mocks.costFields).toHaveBeenLastCalledWith(expect.objectContaining({ provider: 'gemini', model: 'reserva-1', startedAt: expect.any(Date) }))
  })

  it('falha depois de já ter emitido texto: NÃO troca de modelo; grava o erro', async () => {
    mocks.fallbacks = [{ provider: 'anthropic', model: 'reserva', variant: null }]
    mocks.script = async function* () {
      yield { type: 'text-delta', text: 'Começando…' }
      yield { type: 'error', error: Object.assign(new Error('caiu'), { statusCode: 503 }) }
    }
    const { assistant, lines } = await runTurn()
    expect(assistant).toMatchObject({ status: 'error', errorCode: 'provider', text: 'Começando…' })
    expect(mocks.usage).toHaveBeenCalledTimes(1)
    expect(lines.at(-2)).toMatchObject({ type: 'turn-end', status: 'error', errorCode: 'provider' })
  })

  it('parar: grava o parcial como interrompido mesmo que o provedor ignore o abort', async () => {
    mocks.script = async function* () {
      yield { type: 'text-delta', text: 'Parcial' }
      expect(abortTurn(SESSION)).toBe(true) // o "Parar" explícito (`POST …/stop`)
      await new Promise(() => {}) // provedor travado, ignorando o sinal
    }
    vi.useFakeTimers({ toFake: ['setTimeout'] })
    const pending = runTurn()
    await vi.advanceTimersByTimeAsync(5_000)
    vi.useRealTimers()
    const { assistant, lines } = await pending
    expect(assistant).toMatchObject({ status: 'interrupted', errorCode: 'interrupted', text: 'Parcial' })
    expect(lines.find((line) => line.type === 'turn-end')).toMatchObject({ status: 'interrupted' })
    expect(hasLiveTurn(SESSION)).toBe(false)
  })

  it.each(['message', 'confirmation'] as const)('ZC-55: a pessoa sair (stream cancelado) NÃO interrompe o turno (%s): termina como complete', async (kind) => {
    let release: () => void = () => {}
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    mocks.script = async function* ({ abortSignal }) {
      yield { type: 'text-delta', text: 'Começo ' }
      await gate
      expect(abortSignal.aborted).toBe(false)
      yield { type: 'text-delta', text: 'e fim.' }
      yield { type: 'finish', totalUsage: {} }
    }
    const stream = await startTurn({ identity, text: 'Oi', kind })
    const reader = stream.getReader()
    await reader.read()
    await reader.cancel() // fechou o chat / recarregou / a conexão caiu
    release()
    await vi.waitFor(() => expect(mocks.created.find((doc) => doc.role === 'assistant')).toBeTruthy())
    expect(mocks.created.find((doc) => doc.role === 'assistant')).toMatchObject({ status: 'complete', errorCode: null, text: 'Começo e fim.' })
    await vi.waitFor(() => expect(hasLiveTurn(SESSION)).toBe(false))
  })

  it('ZC-55: "Parar" pedido em outra instância chega pelo batimento e interrompe', async () => {
    mocks.script = async function* () {
      yield { type: 'text-delta', text: 'Parcial' }
      mocks.stopRequestedAt = new Date()
      await new Promise(() => {})
    }
    vi.useFakeTimers({ toFake: ['setTimeout', 'setInterval'] })
    const pending = runTurn()
    await vi.advanceTimersByTimeAsync(10_000)
    vi.useRealTimers()
    const { assistant } = await pending
    expect(assistant).toMatchObject({ status: 'interrupted', errorCode: 'interrupted', text: 'Parcial' })
    // O fim do turno limpa o batimento e o pedido de parar.
    expect(mocks.sessionUpdates.at(-1)).toMatchObject({ $set: { turnHeartbeatAt: null, stopRequestedAt: null } })
  })

  it('tempo-limite continua gravando timeout (e não interrompido)', async () => {
    mocks.timeoutMs = 20
    mocks.graceMs = 10
    mocks.script = async function* () {
      yield { type: 'text-delta', text: 'Lento' }
      await new Promise(() => {})
    }
    const { assistant } = await runTurn()
    expect(assistant).toMatchObject({ status: 'interrupted', errorCode: 'timeout', text: 'Lento' })
  })

  it('regressão: ferramenta com data (z.coerce.date) vai ao modelo como JSON Schema, não como Zod cru, e o turno conclui', async () => {
    mocks.extraTools = [{ name: 'campanhas_previa_agenda', modelInput: z.object({ inicio: z.coerce.date().optional() }) }]
    let schema: Record<string, unknown> | null = null
    mocks.script = async function* ({ tools }) {
      // O `streamText` real converte cada `inputSchema` com `asSchema`; com o Zod cru, isto lança
      // "Date cannot be represented in JSON Schema" e o turno inteiro falhava como erro do provedor.
      schema = asSchema((tools.campanhas_previa_agenda as unknown as { inputSchema: Parameters<typeof asSchema>[0] }).inputSchema).jsonSchema as Record<string, unknown>
      yield { type: 'text-delta', text: 'Pronto' }
      yield { type: 'finish', totalUsage: {} }
    }
    const { assistant } = await runTurn()
    expect(assistant).toMatchObject({ status: 'complete', text: 'Pronto' })
    expect(schema).toMatchObject({ type: 'object', properties: { inicio: { type: 'string', format: 'date-time' } } })
  })

  it('ferramenta cujo schema não converte sai do catálogo; o turno segue sem gastar a reserva', async () => {
    mocks.fallbacks = [{ provider: 'anthropic', model: 'reserva', variant: null }]
    mocks.brokenSchema = z.object({ x: z.string() })
    mocks.extraTools = [{ name: 'quebrada', modelInput: mocks.brokenSchema }]
    let names: string[] = []
    mocks.script = async function* ({ tools }) {
      names = Object.keys(tools)
      yield { type: 'text-delta', text: 'Ok' }
      yield { type: 'finish', totalUsage: {} }
    }
    const { assistant } = await runTurn()
    expect(assistant).toMatchObject({ status: 'complete', text: 'Ok' })
    expect(names).toEqual(['produtos_excluir', 'produtos_listar'])
    expect(mocks.usage).toHaveBeenCalledTimes(1)
    expect(mocks.logError).toHaveBeenCalledWith(expect.objectContaining({ tool: 'quebrada' }), expect.any(String))
  })

  it('ZC-24/ZC-91: a tela aberta NÃO vai no contexto da conversa e o destaque do agente sai como linha client-action', async () => {
    mocks.screenTool = true
    mocks.script = async function* ({ tools }) {
      const output = await tools.tela_destacar!.execute({}, { toolCallId: 'c9' })
      yield { type: 'tool-call', toolCallId: 'c9', toolName: 'tela_destacar', input: {} }
      yield { type: 'tool-result', toolCallId: 'c9', output }
      yield { type: 'finish', totalUsage: {} }
    }
    const { lines } = await runTurn({ tela: { caminho: '/acme/dashboard', alvos: ['dashboard.filtros'] } })
    expect(lines).toContainEqual({ type: 'client-action', action: { kind: 'highlight', alvos: ['dashboard.filtros'], legenda: 'Aqui' } })
    expect(JSON.stringify(mocks.messages)).not.toContain('Tela aberta')
    expect(JSON.stringify(mocks.messages)).toContain('Contexto do turno: agora é')
    // A linha de realce não é gravada: reabrir a conversa não refaz o destaque.
    expect(JSON.stringify(mocks.created)).not.toContain('client-action')
  })

  it('ZC-30: ferramenta que entrega arquivo leva o cartão no step-end e na parte gravada (sem URL)', async () => {
    const arquivo = { id: 'r1', nome: 'time.pdf', tamanho: 1200, paginas: 1, empresa: 'acme' }
    mocks.run.mockResolvedValueOnce({ ok: true, code: null, text: '{"ok":true}', arquivo } as never)
    mocks.script = async function* ({ tools }) {
      const output = await tools.produtos_listar!.execute({}, { toolCallId: 'c9' })
      yield { type: 'tool-call', toolCallId: 'c9', toolName: 'produtos_listar', input: {} }
      yield { type: 'tool-result', toolCallId: 'c9', output }
      yield { type: 'finish', totalUsage: {} }
    }
    const { lines, assistant } = await runTurn()
    expect(lines.find((line) => line.type === 'step-end')).toMatchObject({ id: 'c9', state: 'done', arquivo })
    expect((assistant.parts as Array<Record<string, unknown>>).find((part) => part.id === 'c9')).toMatchObject({ arquivo })
  })

  it('conversa já respondendo: 409 ASSISTANT_SESSION_BUSY, sem gravar mensagem', async () => {
    mocks.claimed = false
    await expect(startTurn({ identity, text: 'Oi', kind: 'message' })).rejects.toMatchObject({ status: 409, code: 'ASSISTANT_SESSION_BUSY' })
    expect(mocks.created).toHaveLength(0)
  })
})


describe('ZC-91: cache de prompt est\u00e1vel e ferramenta-proxy', () => {
  const geral = { name: 'conta_resumo', modelInput: z.object({}), group: 'geral' }
  type Tools = Parameters<Script>[0]['tools']
  const call = async function* (tools: Tools, name: string, input: Record<string, unknown>, id: string) {
    yield { type: 'tool-call', toolCallId: id, toolName: name, input }
    const output = await tools[name]!.execute(input, { toolCallId: id })
    yield { type: 'tool-result', toolCallId: id, output }
    return output
  }
  const answer = async function* () {
    yield { type: 'start-step' }
    yield { type: 'text-delta', text: 'Ol\u00e1' }
    yield { type: 'finish-step', usage: { inputTokens: 1000, inputTokenDetails: { cacheReadTokens: 900 }, outputTokens: 20, outputTokenDetails: { reasoningTokens: 5 } } }
    yield { type: 'finish', totalUsage: { inputTokens: 1000 } }
  }

  it('prefixo est\u00e1vel: o turno seguinte come\u00e7a com tudo o que o anterior enviou (inclusive a resposta), com instru\u00e7\u00f5es e ferramentas iguais', async () => {
    mocks.toolLoading = 'dynamic'
    mocks.extraTools = [geral]
    mocks.memoryBlock = 'Prefere respostas curtas.'
    mocks.script = answer
    const first = await runTurn()
    const sent = { messages: mocks.messages, instructions: mocks.instructions, tools: mocks.toolNames }
    mocks.memoryBlock = 'Mem\u00f3ria gravada no meio da conversa.'
    const second = await runTurn()
    expect(mocks.messages.slice(0, sent.messages.length)).toEqual(sent.messages)
    expect(mocks.messages[sent.messages.length]).toEqual({ role: 'assistant', content: 'ok' })
    expect(mocks.instructions).toBe(sent.instructions)
    expect(mocks.toolNames).toEqual(sent.tools)
    // Lista fixa: n\u00facleo + busca + proxy, sem `prepareStep`.
    expect(sent.tools).toEqual(['conta_resumo', 'ferramentas_buscar', 'ferramenta_executar'])
    expect(mocks.prepareStep).toBeUndefined()
    // A nota do turno vai gravada na mensagem da pessoa, igual ao que foi enviado.
    expect(JSON.parse(mocks.created[0]!.modelMessages as string)).toEqual([sent.messages[0]])
    // Mem\u00f3rias congeladas: lidas s\u00f3 no 1\u00ba turno (a nova n\u00e3o muda as instru\u00e7\u00f5es).
    expect(mocks.memoryCalls).toBe(1)
    expect(first.assistant.toolStats).toMatchObject({ motivosMudanca: ['primeiro-turno'], instrucoesMudaram: false })
    expect(second.assistant.toolStats).toMatchObject({ motivosMudanca: [], instrucoesMudaram: false, ferramentasMudaram: false, corteHistorico: false })
  })

  it('troca de empresa rel\u00ea as mem\u00f3rias e registra o motivo, s\u00f3 com c\u00f3digos', async () => {
    mocks.toolLoading = 'dynamic'
    mocks.script = answer
    await runTurn()
    mocks.memoryBlock = 'Mem\u00f3ria da empresa Acme.'
    const { assistant } = await runTurn({ identity: { ...identity, companySlug: 'acme', companyId: 'aaaaaaaaaaaaaaaaaaaaaaaa' } as never })
    expect(mocks.memoryCalls).toBe(2)
    expect(assistant.toolStats).toMatchObject({ instrucoesMudaram: true, motivosMudanca: ['empresa', 'memorias'] })
    // O estado guarda hashes, nunca o texto das instruções.
    expect(JSON.stringify((mocks.session.promptState as { hashes: unknown }).hashes)).not.toContain('Empresa acme')
  })

  it('memórias: falha sem cache não congela a ausência; o turno seguinte tenta de novo e congela a leitura boa', async () => {
    mocks.script = answer
    mocks.memorySource = 'none'
    const first = await runTurn()
    expect(mocks.memoryCalls).toBe(1)
    expect((mocks.session.promptState as { memoryOk: boolean }).memoryOk).toBe(false)
    mocks.memorySource = 'live'
    mocks.memoryBlock = 'Prefere respostas curtas.'
    await runTurn()
    expect(mocks.memoryCalls).toBe(2)
    expect(mocks.instructions).toContain('Prefere respostas curtas.')
    await runTurn()
    expect(mocks.memoryCalls).toBe(2)
    expect(first.assistant.status).toBe('complete')
  })

  it('F1: o cronômetro da etapa começa antes da chamada ao provedor, não no start-step (que chega com o 1º trecho)', async () => {
    mocks.script = async function* ({ callStart }) {
      callStart()
      await new Promise((resolve) => setTimeout(resolve, 40))
      // A SDK só emite o start-step junto com o primeiro trecho do provedor.
      yield { type: 'start-step' }
      yield { type: 'text-delta', text: 'Olá' }
      yield { type: 'finish-step', usage: { inputTokens: 10 } }
      yield { type: 'finish', totalUsage: {} }
    }
    const { assistant } = await runTurn()
    const [step] = (assistant.toolStats as { etapasDetalhe: Array<{ primeiroTrechoMs: number; primeiroTextoMs: number; duracaoMs: number }> }).etapasDetalhe
    expect(step!.primeiroTrechoMs).toBeGreaterThanOrEqual(35)
    expect(step!.primeiroTextoMs).toBeGreaterThanOrEqual(35)
    expect(step!.duracaoMs).toBeGreaterThanOrEqual(35)
  })

  it('métricas por etapa: primeiro trecho, primeiro texto, duração e tokens (entrada, cache, raciocínio e saída)', async () => {
    mocks.toolLoading = 'dynamic'
    mocks.script = answer
    const { assistant } = await runTurn()
    const stats = assistant.toolStats as Record<string, unknown>
    expect(stats).toMatchObject({ modo: 'dynamic', etapas: 1, tokensEntradaPorEtapa: [1000], corteHistorico: false, execucoes: 0, buscas: 0 })
    expect(stats.etapasDetalhe).toEqual([{ primeiroTrechoMs: expect.any(Number), primeiroTextoMs: expect.any(Number), duracaoMs: expect.any(Number), entrada: 1000, cacheLido: 900, raciocinio: 5, saida: 20 }])
    expect(stats.preparoMs).toEqual(expect.any(Number))
    const metrics = mocks.logInfo.mock.calls.find((args) => args[1] === '[assistant] m\u00e9tricas do turno')![0] as Record<string, unknown>
    expect(metrics).toMatchObject({ etapasDetalhe: [expect.objectContaining({ cacheLido: 900 })] })
  })

  it('proxy: busca devolve o esquema; executar pede a confirma\u00e7\u00e3o da ferramenta REAL e o passo mostra a real', async () => {
    mocks.toolLoading = 'dynamic'
    let found: { encontradas: Array<Record<string, unknown>> } | null = null
    mocks.script = async function* ({ tools }) {
      found = JSON.parse((yield* call(tools, 'ferramentas_buscar', { consulta: 'excluir produto' }, 'b1')) as string)
      yield* call(tools, 'ferramenta_executar', { nome: 'produtos_excluir', entrada: { id: 'x' } }, 'e1')
      yield* call(tools, 'ferramenta_executar', { nome: 'produtos_listar', entrada: { id: 'y' } }, 'e2')
      yield { type: 'finish', totalUsage: {} }
    }
    const { assistant, lines } = await runTurn()
    expect(found!.encontradas.find((hit) => hit.nome === 'produtos_excluir')).toMatchObject({ esquema: { type: 'object', properties: { id: { type: 'string' } } } })
    expect(mocks.requestConfirmation).toHaveBeenCalledWith(expect.anything(), expect.any(String), expect.objectContaining({ name: 'produtos_excluir' }), { id: 'x' }, 'e1', undefined)
    expect(mocks.run).toHaveBeenCalledWith({ id: 'y' })
    const toolParts = (assistant.parts as Array<Record<string, unknown>>).filter((part) => part.type === 'tool')
    expect(toolParts.map((part) => [part.name, part.label])).toEqual([
      ['ferramentas_buscar', 'Procurando o recurso certo'],
      ['produtos_excluir', 'Passo produtos_excluir'],
      ['produtos_listar', 'Passo produtos_listar'],
    ])
    expect(lines.find((line) => line.id === 'e1' && line.type === 'step-end')).toMatchObject({ confirmation: { actionId: 'act-1', status: 'pending' } })
    expect(JSON.stringify(lines)).not.toContain('ferramenta_executar')
    expect(assistant.toolStats).toMatchObject({ buscas: 1, execucoes: 2, execucoesInvalidas: 0 })
  })

  it('proxy: nome desconhecido, fora do perfil e com esquema quebrado recebem o MESMO erro; entrada inv\u00e1lida volta com campos e esquema', async () => {
    mocks.toolLoading = 'dynamic'
    mocks.brokenSchema = z.object({ x: z.string() })
    mocks.extraTools = [{ name: 'quebrada', modelInput: mocks.brokenSchema }]
    const outputs: unknown[] = []
    mocks.script = async function* ({ tools }) {
      for (const [id, nome] of [['u1', 'nao_existe'], ['u2', 'usuarios_excluir'], ['u3', 'quebrada']] as const) outputs.push(yield* call(tools, 'ferramenta_executar', { nome, entrada: {} }, id))
      outputs.push(yield* call(tools, 'ferramenta_executar', { nome: 'produtos_listar', entrada: { id: 5 } }, 'i1'))
      yield { type: 'finish', totalUsage: {} }
    }
    const { assistant } = await runTurn()
    expect(outputs[0]).toEqual(outputs[1])
    expect(outputs[0]).toEqual(outputs[2])
    expect(outputs[0]).toEqual({ erro: 'TOOL_UNAVAILABLE: ferramenta n\u00e3o encontrada ou indispon\u00edvel para voc\u00ea.' })
    expect(outputs[3]).toMatchObject({ erro: 'INVALID_INPUT', campos: [{ campo: 'id', mensagem: expect.any(String) }], esquema: { type: 'object' } })
    expect(mocks.run).not.toHaveBeenCalled()
    expect(mocks.logError).toHaveBeenCalledWith(expect.objectContaining({ tool: 'quebrada' }), expect.any(String))
    // Passo sem ferramenta real: r\u00f3tulo gen\u00e9rico e sem a entrada.
    const unknownPart = (assistant.parts as Array<Record<string, unknown>>).find((part) => part.id === 'u1')
    expect(unknownPart).toMatchObject({ label: 'Procurando o recurso certo', input: null, state: 'error', errorCode: 'TOOL_UNAVAILABLE' })
    expect(assistant.toolStats).toMatchObject({ execucoes: 4, execucoesInvalidas: 4 })
  })

  it('proxy: o passo gravado mascara os segredos pela ferramenta real', async () => {
    mocks.toolLoading = 'dynamic'
    mocks.segredos = ['id']
    mocks.script = async function* ({ tools }) {
      yield* call(tools, 'ferramenta_executar', { nome: 'produtos_listar', entrada: { id: 'segredo-123' } }, 's1')
      yield { type: 'finish', totalUsage: {} }
    }
    const { assistant } = await runTurn()
    const part = (assistant.parts as Array<Record<string, unknown>>).find((item) => item.id === 's1')!
    expect(part.name).toBe('produtos_listar')
    expect(String(part.input)).not.toContain('segredo-123')
    expect(mocks.run).toHaveBeenCalledWith({ id: 'segredo-123' })
  })

  it('sess\u00e3o de guia: o bloco do guia e da tela vai gravado com a mensagem da pessoa', async () => {
    mocks.session = { tipo: 'guia' }
    mocks.script = answer
    await runTurn({ tela: { caminho: '/acme/dashboard', alvos: ['dashboard.filtros'] } })
    expect(JSON.stringify(mocks.messages)).toContain('Tela aberta: Dashboard.')
    expect(String(mocks.created.find((doc) => doc.role === 'user')!.modelMessages)).toContain('Tela aberta: Dashboard.')
  })

  it('corte do hist\u00f3rico: s\u00f3 ao passar do limite, gravado na sess\u00e3o e mantido no turno seguinte', async () => {
    mocks.budget = 2_000
    mocks.session = { summary: 'Falamos de produtos.' }
    mocks.created = [
      { seq: 0, role: 'user', modelMessages: JSON.stringify([{ role: 'user', content: 'antiga' }]) },
      { seq: 1, role: 'assistant', modelMessages: JSON.stringify([{ role: 'assistant', content: 'x'.repeat(3_000) }]) },
      { seq: 2, role: 'user', modelMessages: JSON.stringify([{ role: 'user', content: 'anterior' }]) },
      { seq: 3, role: 'assistant', modelMessages: JSON.stringify([{ role: 'assistant', content: 'resposta anterior' }]) },
    ]
    mocks.script = answer
    const first = await runTurn()
    expect(first.assistant.toolStats).toMatchObject({ corteHistorico: true })
    const cut = mocks.sessionUpdates.find((update) => (update.$set as Record<string, unknown>)?.historyCut)!.$set as { historyCut: { fromSeq: number; summary: string } }
    expect(cut.historyCut).toMatchObject({ fromSeq: 2, summary: 'Falamos de produtos.' })
    expect(mocks.messages[0]).toMatchObject({ role: 'user', content: expect.stringContaining('Falamos de produtos.') })
    const before = mocks.messages
    const second = await runTurn()
    expect(second.assistant.toolStats).toMatchObject({ corteHistorico: false })
    expect(mocks.messages.slice(0, before.length)).toEqual(before)
  })

  it('modo full mant\u00e9m o cat\u00e1logo completo: sem prepareStep e sem meta-ferramentas', async () => {
    let names: string[] = []
    mocks.script = async function* ({ tools }) {
      names = Object.keys(tools)
      yield { type: 'finish-step', usage: { inputTokens: 999 } }
      yield { type: 'finish', totalUsage: {} }
    }
    const { assistant } = await runTurn()
    expect(mocks.prepareStep).toBeUndefined()
    expect(names).toEqual(['produtos_excluir', 'produtos_listar'])
    expect(mocks.instructions).not.toContain('Ferramentas sob demanda')
    expect(assistant.toolStats).toMatchObject({ modo: 'full', etapas: 1, ferramentasPorEtapa: [2], tokensEntradaPorEtapa: [999] })
  })
})
