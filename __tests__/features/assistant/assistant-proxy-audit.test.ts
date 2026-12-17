import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * ZC-91: a escrita feita pela ferramenta-proxy no caminho REAL do chat (`startTurn` → `runTurnTool` → `runAppTool` →
 * executor do MCP) chega ao executor com a ferramenta real na origem da auditoria. Só a AI SDK, o banco e o próprio
 * executor (onde a origem é lida) são simulados; as ferramentas do turno, a proxy e o `runAppTool` são os de verdade.
 */

const USER = '999999999999999999999999'
const SESSION = 'dddddddddddddddddddddddd'

type Tools = Record<string, { execute: (input: unknown, options: { toolCallId: string }) => Promise<unknown> }>

const mocks = vi.hoisted(() => ({
  created: [] as Array<Record<string, unknown>>,
  origins: [] as unknown[],
  executeTool: vi.fn(),
  toolNames: [] as string[],
  output: null as unknown,
}))

vi.mock('ai', async (importOriginal) => {
  const original = await importOriginal<typeof import('ai')>()
  return {
    ...original,
    streamText: (options: { tools: Tools }) => {
      mocks.toolNames = Object.keys(options.tools)
      const fullStream = (async function* () {
        const input = { nome: 'agente_assistente_config_salvar', entrada: { displayName: 'Agente Oberon' } }
        yield { type: 'tool-call', toolCallId: 'p1', toolName: 'ferramenta_executar', input }
        mocks.output = await options.tools.ferramenta_executar!.execute(input, { toolCallId: 'p1' })
        yield { type: 'tool-result', toolCallId: 'p1', output: mocks.output }
        yield { type: 'finish', totalUsage: {} }
      })()
      return { fullStream, responseMessages: Promise.resolve([{ role: 'assistant', content: 'ok' }]), steps: Promise.resolve([]) }
    },
  }
})
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/auth/server', async () => {
  const { buildAuthContext } = await import('@/lib/auth/context')
  const { makeUser } = await import('../../helpers/auth')
  return { getAuthContext: async () => buildAuthContext(makeUser(['admin'])), findActiveCompanyBySlug: async () => null }
})
vi.mock('@/features/mcp/server/tool-executor', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/features/mcp/server/tool-executor')>()
  return { ...original, executeTool: mocks.executeTool }
})
vi.mock('@/lib/ai/usage', () => ({ recordAiUsage: vi.fn() }))
vi.mock('@/lib/ai/pricing/record', () => ({ callCostFields: vi.fn(async () => null) }))
vi.mock('@/lib/ai/model', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/ai/model')>()),
  prepareLanguageModel: async () => ({ model: 'principal', providerOptions: {}, reasoning: null, apiKeyId: null, takeStepCost: () => null, dispose: async () => undefined }),
}))
vi.mock('@/features/ai/server/settings', () => ({
  loadAiFeature: async () => ({ settings: { enabled: true, provider: 'openai', model: 'principal', variant: null, temperature: null, maxOutputTokens: null, instructions: 'x', displayName: 'Agente Titania', fallbacks: [], disabledTools: [], confirmationOverrides: {}, title: { provider: null, model: null, variant: null }, titleInstructions: 'x', toolLoading: 'dynamic' } }),
  availabilityOf: async () => ({ available: true, reason: null }),
}))
vi.mock('@/features/assistant/server/confirmations', () => ({ requestConfirmation: vi.fn() }))
vi.mock('@/features/assistant/server/memory', () => ({ assistantMemoryContext: async () => ({ block: '', source: 'live', cachedAt: null, reason: null }) }))
vi.mock('@/features/assistant/server/skills', () => ({ enabledSkills: async () => [] }))
vi.mock('@/features/assistant/server/mcp', () => ({ connectMcp: vi.fn(), headersOf: () => ({}), mcpServersFor: async () => [] }))
vi.mock('@/features/assistant/server/titler', () => ({ refreshSessionTitle: vi.fn(async () => undefined) }))
vi.mock('@/features/assistant/server/sessions', () => ({ publishSessionUpdated: vi.fn(), toMessageDto: (doc: { _id: unknown }) => ({ id: String(doc._id) }), toSessionDto: (doc: { _id: unknown }) => ({ id: String(doc._id) }) }))
vi.mock('@/lib/db/models/Assistant', () => ({
  AssistantSession: {
    findOneAndUpdate: () => ({ lean: async () => ({ _id: SESSION, summary: '', nextSeq: 0 }) }),
    exists: async () => ({ _id: SESSION }),
    updateOne: async () => undefined,
    findById: () => ({ lean: async () => ({ _id: SESSION }) }),
  },
  AssistantMessage: {
    find: () => ({ sort: () => ({ select: () => ({ lean: async () => mocks.created.map((doc) => ({ seq: doc.seq, role: doc.role, modelMessages: doc.modelMessages })) }) }) }),
    create: async (doc: Record<string, unknown>) => {
      mocks.created.push(doc)
      return { toObject: () => ({ ...doc, _id: doc._id ?? 'user-msg' }) }
    },
  },
}))

import { startTurn } from '@/features/assistant/server/runner'
import { currentAuditOrigin } from '@/lib/auth/token-principal-store'

beforeEach(() => {
  mocks.created = []
  mocks.origins = []
  mocks.executeTool.mockReset()
  mocks.executeTool.mockImplementation(async (tool: { name: string }) => {
    // O ponto em que a rota espelhada lê a origem para gravar a auditoria.
    mocks.origins.push(currentAuditOrigin())
    return { ok: true, status: 200, result: { content: [{ type: 'text', text: `{"ok":true,"ferramenta":"${tool.name}"}` }] } }
  })
})

describe('auditoria da escrita pela ferramenta-proxy (caminho do chat)', () => {
  it('a mutação chega ao executor como a ferramenta real, com canal assistente e a conversa', async () => {
    const stream = await startTurn({ identity: { userId: USER, authId: 'auth-1', sessionId: SESSION, displayName: '', companySlug: null, companyId: null }, text: 'Mude seu nome para Agente Oberon', kind: 'message' })
    const reader = stream.getReader()
    while (!(await reader.read()).done);
    // Só a lista fixa foi ao provedor: a ferramenta real foi alcançada pela proxy.
    expect(mocks.toolNames).toContain('ferramenta_executar')
    expect(mocks.toolNames).not.toContain('agente_assistente_config_salvar')
    expect(mocks.executeTool).toHaveBeenCalledTimes(1)
    expect(mocks.executeTool).toHaveBeenCalledWith(expect.objectContaining({ name: 'agente_assistente_config_salvar' }), { displayName: 'Agente Oberon' }, expect.anything(), expect.anything())
    expect(mocks.origins).toEqual([{ canal: 'assistente', sessaoId: SESSION, ferramenta: 'agente_assistente_config_salvar' }])
    const assistant = mocks.created.find((doc) => doc.role === 'assistant')!
    expect((assistant.parts as Array<Record<string, unknown>>).find((part) => part.id === 'p1')).toMatchObject({ name: 'agente_assistente_config_salvar', state: 'done' })
  })
})
