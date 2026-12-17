import { beforeEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'

/**
 * Turno do assistente (`startTurn`/`executeTurn`) com a AI SDK simulada: interceptação das ferramentas que pedem
 * confirmação, reserva só antes de emitir, interrupção gravando o parcial e o turno concorrente (409).
 */

const USER = '999999999999999999999999'
const SESSION = 'dddddddddddddddddddddddd'

type Part = Record<string, unknown>
type StepTools = { activeTools: string[]; toolOrder: string[] }
type Script = (args: { tools: Record<string, { execute: (input: unknown, options: { toolCallId: string }) => Promise<unknown> }>; abortSignal: AbortSignal; model: string; prepareStep: (() => StepTools) | undefined }) => AsyncGenerator<Part>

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
  loadedTools: [] as Array<{ name: string; lastUsedAt: Date }>,
  prepareStep: undefined as (() => StepTools) | undefined,
  instructions: '',
  logInfo: vi.fn(),
  brokenSchema: null as unknown,
  logError: vi.fn(),
  messages: [] as unknown[],
  screenTool: false,
  stopRequestedAt: null as Date | null,
  timeoutMs: 240_000,
  graceMs: 3_000,
  prepareCalls: [] as unknown[][],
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
  }
})

vi.mock('ai', async (importOriginal) => {
  const original = await importOriginal<typeof import('ai')>()
  return {
    ...original,
    streamText: (options: { tools: never; abortSignal: AbortSignal; model: string; messages: unknown[]; prepareStep?: () => StepTools; instructions: string }) => {
      mocks.messages = options.messages
      mocks.prepareStep = options.prepareStep
      mocks.instructions = options.instructions
      const stream = mocks.script({ tools: options.tools, abortSignal: options.abortSignal, model: options.model, prepareStep: options.prepareStep })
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
  return { getAuthContext: async () => buildAuthContext(makeUser(['admin'])), findActiveCompanyBySlug: async () => null }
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
vi.mock('@/features/assistant/server/memory', () => ({ assistantMemoryContext: async () => ({ block: '', source: 'none', cachedAt: null, reason: null }) }))
vi.mock('@/features/assistant/server/titler', () => ({ refreshSessionTitle: vi.fn(async () => undefined) }))
vi.mock('@/features/assistant/server/sessions', () => ({
  publishSessionUpdated: vi.fn(),
  toMessageDto: (doc: { _id: unknown; text: string; clientMessageId?: string | null }) => ({ id: String(doc._id), text: doc.text, clientMessageId: doc.clientMessageId ?? null }),
  toSessionDto: (doc: { _id: unknown }) => ({ id: String(doc._id) }),
}))
vi.mock('@/features/assistant/server/turn-tools', () => {
  const tool = (name: string, confirms: boolean) => ({ name, title: name, label: `Passo ${name}`, group: 'produtos', risk: confirms ? 'destructive' : 'read', description: name, confirms, modelInput: z.object({}), run: mocks.run })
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
    findOneAndUpdate: () => ({ lean: async () => (mocks.claimed ? { _id: SESSION, summary: '', nextSeq: 0, stopRequestedAt: mocks.stopRequestedAt, loadedTools: mocks.loadedTools } : null) }),
    exists: async () => ({ _id: SESSION }),
    updateOne: async (_filter: unknown, update: Record<string, unknown>) => void mocks.sessionUpdates.push(update),
    findById: () => ({ lean: async () => ({ _id: SESSION }) }),
  },
  AssistantMessage: {
    // Histórico = o que o turno já gravou (a mensagem da pessoa), como no banco.
    find: () => ({ sort: () => ({ select: () => ({ lean: async () => mocks.created.map((doc) => ({ role: doc.role, modelMessages: doc.modelMessages })) }) }) }),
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
  const assistant = mocks.created.find((doc) => doc.role === 'assistant')!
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
  mocks.loadedTools = []
  mocks.prepareStep = undefined
  mocks.instructions = ''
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

  it('ZC-24: a tela aberta vai no contexto do turno e o destaque do agente sai como linha client-action', async () => {
    mocks.screenTool = true
    mocks.script = async function* ({ tools }) {
      const output = await tools.tela_destacar!.execute({}, { toolCallId: 'c9' })
      yield { type: 'tool-call', toolCallId: 'c9', toolName: 'tela_destacar', input: {} }
      yield { type: 'tool-result', toolCallId: 'c9', output }
      yield { type: 'finish', totalUsage: {} }
    }
    const { lines } = await runTurn({ tela: { caminho: '/acme/dashboard', alvos: ['dashboard.filtros'] } })
    expect(lines).toContainEqual({ type: 'client-action', action: { kind: 'highlight', alvos: ['dashboard.filtros'], legenda: 'Aqui' } })
    expect(JSON.stringify(mocks.messages)).toContain('Tela aberta: Dashboard.')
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

describe('ZC-88: ferramentas sob demanda no turno', () => {
  const geral = { name: 'conta_resumo', modelInput: z.object({}), group: 'geral' }
  type Tools = Parameters<Script>[0]['tools']
  const call = async function* (tools: Tools, name: string, input: unknown, id: string) {
    yield { type: 'tool-call', toolCallId: id, toolName: name, input }
    const output = await tools[name]!.execute(input, { toolCallId: id })
    yield { type: 'tool-result', toolCallId: id, output }
  }

  it('começa só com o núcleo e as meta-ferramentas; a busca ativa o resultado na etapa seguinte; o conjunto é gravado', async () => {
    mocks.toolLoading = 'dynamic'
    mocks.extraTools = [geral]
    const steps: StepTools[] = []
    let found: unknown = null
    mocks.script = async function* ({ tools, prepareStep }) {
      steps.push(prepareStep!())
      yield* call(tools, 'ferramentas_buscar', { consulta: 'produtos_excluir' }, 'b1')
      yield { type: 'finish-step', usage: { inputTokens: 120 } }
      steps.push(prepareStep!())
      found = await tools.ferramentas_buscar!.execute({ consulta: 'produtos_listar' }, { toolCallId: 'b2' })
      yield* call(tools, 'produtos_listar', {}, 'p1')
      yield { type: 'finish-step', usage: { inputTokens: 150 } }
      steps.push(prepareStep!())
      yield { type: 'text-delta', text: 'Pronto' }
      yield { type: 'finish-step', usage: { inputTokens: 160 } }
      yield { type: 'finish', totalUsage: { inputTokens: 430 } }
    }
    const { assistant, lines } = await runTurn()
    expect(steps[0]!.activeTools).toEqual(['conta_resumo', 'ferramentas_buscar', 'ferramentas_carregar'])
    expect(steps[0]!.toolOrder).toEqual(steps[0]!.activeTools)
    // Núcleo primeiro, carregadas na ordem de carga, e a lista só cresce dentro do turno.
    expect(steps[1]!.activeTools.slice(0, 3)).toEqual(['conta_resumo', 'ferramentas_buscar', 'ferramentas_carregar'])
    expect(steps[1]!.activeTools).toContain('produtos_excluir')
    expect(steps[2]!.activeTools.slice(0, steps[1]!.activeTools.length)).toEqual(steps[1]!.activeTools)
    expect(JSON.stringify(found)).not.toContain('"type":"object"')
    // O catálogo do prompt lista domínios, nunca nomes de ferramentas de domínio.
    expect(mocks.instructions).toContain('## Ferramentas sob demanda')
    expect(mocks.instructions).toContain('- produtos — Produtos')
    expect(mocks.instructions).not.toContain('produtos_excluir')
    // O chat mostra só o rótulo humano da busca.
    expect(lines.find((line) => line.type === 'step-start')).toMatchObject({ label: 'Procurando o recurso certo' })
    expect(JSON.stringify(lines)).not.toContain('ferramentas_buscar')
    const saved = (mocks.sessionUpdates.at(-1)!.$set as { loadedTools: Array<{ name: string }> }).loadedTools.map((item) => item.name)
    expect(saved).toEqual(expect.arrayContaining(['produtos_excluir', 'produtos_listar']))
    expect(assistant.toolStats).toMatchObject({ modo: 'dynamic', etapas: 3, ferramentasPorEtapa: [3, 5, 5], tokensEntradaPorEtapa: [120, 150, 160], buscas: 2, carregadasNoInicio: 0, carregadasNoTurno: 2 })
    // Métricas no log só com números.
    const metrics = mocks.logInfo.mock.calls.find((args) => args[1] === '[assistant] métricas do turno')![0] as Record<string, unknown>
    expect(JSON.stringify(metrics)).not.toMatch(/produtos_|ferramentas_/)
  })

  it('o conjunto gravado volta no turno seguinte, revalidado: o que saiu do perfil cai fora', async () => {
    mocks.toolLoading = 'dynamic'
    mocks.loadedTools = [
      { name: 'produtos_listar', lastUsedAt: new Date('2026-12-01') },
      { name: 'clientes_excluir', lastUsedAt: new Date('2026-12-02') },
    ]
    let first: StepTools | null = null
    mocks.script = async function* ({ prepareStep }) {
      first = prepareStep!()
      yield { type: 'text-delta', text: 'Ok' }
      yield { type: 'finish', totalUsage: {} }
    }
    const { assistant } = await runTurn()
    expect(first!.activeTools).toEqual(['ferramentas_buscar', 'ferramentas_carregar', 'produtos_listar'])
    const saved = (mocks.sessionUpdates.at(-1)!.$set as { loadedTools: Array<{ name: string }> }).loadedTools.map((item) => item.name)
    expect(saved).toEqual(['produtos_listar'])
    expect(assistant.toolStats).toMatchObject({ carregadasNoInicio: 1, descartadasNaRevalidacao: 1 })
  })

  it('carregar um nome fora do perfil e um inexistente dá o mesmo resultado, sem revelar a existência', async () => {
    mocks.toolLoading = 'dynamic'
    let output: unknown = null
    mocks.script = async function* ({ tools }) {
      output = await tools.ferramentas_carregar!.execute({ nomes: ['clientes_excluir', 'nao_existe', 'produtos_listar'] }, { toolCallId: 'l1' })
      yield { type: 'finish', totalUsage: {} }
    }
    await runTurn()
    const parsed = JSON.parse(output as string) as { carregadas: string[]; indisponiveis: Array<{ nome: string; motivo: string }> }
    expect(parsed.carregadas).toEqual(['produtos_listar'])
    expect(parsed.indisponiveis).toEqual([
      { nome: 'clientes_excluir', motivo: 'não encontrada ou indisponível para você' },
      { nome: 'nao_existe', motivo: 'não encontrada ou indisponível para você' },
    ])
  })

  it('o schema só é convertido para o que é ativado; schema quebrado vira indisponível na carga', async () => {
    mocks.toolLoading = 'dynamic'
    mocks.brokenSchema = z.object({ x: z.string() })
    mocks.extraTools = [{ name: 'quebrada', modelInput: mocks.brokenSchema }]
    let output: unknown = null
    let errorsBeforeLoad = -1
    mocks.script = async function* ({ tools }) {
      errorsBeforeLoad = mocks.logError.mock.calls.length
      output = await tools.ferramentas_carregar!.execute({ nomes: ['quebrada'] }, { toolCallId: 'l1' })
      yield { type: 'finish', totalUsage: {} }
    }
    const { assistant } = await runTurn()
    expect(errorsBeforeLoad).toBe(0)
    expect(JSON.parse(output as string)).toMatchObject({ carregadas: [], indisponiveis: [{ nome: 'quebrada' }] })
    expect(mocks.logError).toHaveBeenCalledWith(expect.objectContaining({ tool: 'quebrada' }), expect.any(String))
    expect(assistant.status).toBe('complete')
  })

  it('turno interrompido grava o conjunto carregado até ali', async () => {
    mocks.toolLoading = 'dynamic'
    mocks.timeoutMs = 50
    mocks.graceMs = 10
    mocks.script = async function* ({ tools }) {
      yield* call(tools, 'ferramentas_carregar', { nomes: ['produtos_listar'] }, 'l1')
      await new Promise(() => {})
    }
    const { assistant } = await runTurn()
    expect(assistant.status).toBe('interrupted')
    const saved = (mocks.sessionUpdates.at(-1)!.$set as { loadedTools: Array<{ name: string }> }).loadedTools.map((item) => item.name)
    expect(saved).toEqual(['produtos_listar'])
  })

  it('modo full mantém o catálogo completo: sem prepareStep e sem meta-ferramentas', async () => {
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
    expect(mocks.sessionUpdates.at(-1)!.$set).not.toHaveProperty('loadedTools')
    expect(assistant.toolStats).toMatchObject({ modo: 'full', etapas: 1, ferramentasPorEtapa: [2], tokensEntradaPorEtapa: [999] })
  })
})
