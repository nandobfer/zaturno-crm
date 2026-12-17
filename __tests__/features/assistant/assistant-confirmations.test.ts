import { beforeEach, describe, expect, it, vi } from 'vitest'

const ACTION = 'cccccccccccccccccccccccc'
const SESSION = 'dddddddddddddddddddddddd'
const USER = '999999999999999999999999'

const mocks = vi.hoisted(() => ({
  pending: null as Record<string, unknown> | null,
  settings: { enabled: true, disabledTools: [] as string[] },
  runAppTool: vi.fn(async () => ({ ok: true, code: null, text: '{"ok":true}' })),
  sessionRunning: false,
  server: null as Record<string, unknown> | null,
  callMcpTool: vi.fn(async () => ({ ok: true, code: null, text: 'feito' })),
  roles: ['r1'] as string[],
  partStatus: [] as string[],
  decryptFails: false,
}))

const lean = <T,>(value: T) => ({ lean: async () => value, select: () => ({ lean: async () => value }) })

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/crypto/secretBox', () => ({
  encryptSecret: (value: string) => ({ v: value }),
  decryptSecret: (box: { v: string }) => {
    if (mocks.decryptFails) throw new Error('chave trocada')
    return box.v
  },
}))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/auth/server', () => ({ getAuthContext: async () => ({ roles: mocks.roles.map((id) => ({ id })) }) }))
vi.mock('@/features/ai/server/settings', () => ({ loadAiFeature: async () => ({ settings: mocks.settings }) }))
vi.mock('@/features/assistant/server/turn-tools', () => ({
  runAppTool: mocks.runAppTool,
  memoryToolsFor: () => [],
  callMcpTool: mocks.callMcpTool,
  principalOf: () => ({ canal: 'assistente' }),
  scopedAuthFor: async (auth: unknown) => auth,
}))
vi.mock('@/features/assistant/server/confirmation-summary', () => ({ describeAction: async () => 'resumo' }))
vi.mock('@/lib/db/models/Assistant', () => ({
  AssistantSession: { exists: async () => (mocks.sessionRunning ? { _id: SESSION } : null) },
  AssistantMcpServer: { findById: () => lean(mocks.server) },
  AssistantMessage: {
    findById: () => lean({ _id: 'm1', parts: [{ type: 'tool', confirmation: { actionId: ACTION, summary: 'x', status: 'pending' } }] }),
    updateOne: async (_filter: unknown, update: { $set: { parts: Array<{ confirmation: { status: string } }> } }) => void mocks.partStatus.push(update.$set.parts[0]!.confirmation.status),
  },
  AssistantPendingAction: {
    findOne: () => lean(mocks.pending),
    // Reclama só se ainda estiver pendente (o banco faz isso atomicamente).
    findOneAndUpdate: (filter: { status: string }, update: { $set: Record<string, unknown> }) => {
      const current = mocks.pending
      const claimed = current && current.status === filter.status && (current.expiresAt as Date) > new Date()
      if (claimed) mocks.pending = { ...current, ...update.$set }
      return lean(claimed ? mocks.pending : null)
    },
    updateOne: async (_filter: unknown, update: { $set: Record<string, unknown> }) => {
      if (mocks.pending) mocks.pending = { ...mocks.pending, ...update.$set }
    },
  },
}))

import { decideAction } from '@/features/assistant/server/confirmations'

const identity = { userId: USER, authId: 'auth-1', displayName: 'Agente Titania', companyId: null }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.settings = { enabled: true, disabledTools: [] }
  mocks.sessionRunning = false
  mocks.decryptFails = false
  mocks.roles = ['r1']
  mocks.partStatus = []
  mocks.server = { _id: 'eeeeeeeeeeeeeeeeeeeeeeee', name: 'Serviço', enabled: true, roleIds: ['r1'], tools: [{ name: 'apagar' }] }
  mocks.pending = {
    _id: ACTION,
    sessionId: SESSION,
    userId: USER,
    messageId: 'ffffffffffffffffffffffff',
    toolCallId: 'call-1',
    toolName: 'produtos_excluir',
    summary: 'Exclui um produto',
    input: JSON.stringify({ v: JSON.stringify({ input: { id: 'aaaaaaaaaaaaaaaaaaaaaaaa' } }) }),
    companySlug: 'acme',
    status: 'pending',
    expiresAt: new Date(Date.now() + 60_000),
  }
})

describe('confirmações do assistente (Confirmar/Cancelar no chat)', () => {
  it('confirmar executa pelo mesmo caminho do turno, com a empresa do pedido', async () => {
    const outcome = await decideAction(ACTION, 'confirm', identity)
    expect(outcome.status).toBe('confirmed')
    expect(mocks.runAppTool).toHaveBeenCalledWith(expect.objectContaining({ name: 'produtos_excluir' }), { id: 'aaaaaaaaaaaaaaaaaaaaaaaa' }, expect.objectContaining({ companySlug: 'acme', sessionId: SESSION }))
  })

  it('ZC-88: a execução confirmada resolve pelo catálogo completo, independente do conjunto carregado na conversa', async () => {
    // Conversa sem nenhuma ferramenta carregada sob demanda e ação de outra ferramenta do catálogo.
    mocks.pending = { ...mocks.pending!, toolName: 'campanhas_iniciar' }
    const outcome = await decideAction(ACTION, 'confirm', identity)
    expect(outcome.status).toBe('confirmed')
    expect(mocks.runAppTool).toHaveBeenCalledWith(expect.objectContaining({ name: 'campanhas_iniciar' }), { id: 'aaaaaaaaaaaaaaaaaaaaaaaa' }, expect.objectContaining({ companySlug: 'acme' }))
  })

  it('a política vale também na execução confirmada: desligada depois do pedido → não executa', async () => {
    mocks.settings = { enabled: true, disabledTools: ['produtos_excluir'] }
    const outcome = await decideAction(ACTION, 'confirm', identity)
    expect(outcome.status).toBe('failed')
    expect(outcome.result?.code).toBe('FORBIDDEN')
    expect(mocks.runAppTool).not.toHaveBeenCalled()
  })

  it('duas decisões ao mesmo tempo: só uma executa; a outra recebe 409', async () => {
    const results = await Promise.allSettled([decideAction(ACTION, 'confirm', identity), decideAction(ACTION, 'confirm', identity)])
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1)
    expect(results.find((result) => result.status === 'rejected')).toMatchObject({ reason: expect.objectContaining({ status: 409 }) })
    expect(mocks.runAppTool).toHaveBeenCalledTimes(1)
  })

  it('cancelar não executa nada', async () => {
    expect((await decideAction(ACTION, 'cancel', identity)).status).toBe('cancelled')
    expect(mocks.runAppTool).not.toHaveBeenCalled()
  })

  it('confirmação vencida → 409 e nada é executado', async () => {
    mocks.pending = { ...mocks.pending!, expiresAt: new Date(Date.now() - 1000) }
    await expect(decideAction(ACTION, 'confirm', identity)).rejects.toMatchObject({ status: 409, code: 'ASSISTANT_ACTION_EXPIRED' })
    expect(mocks.runAppTool).not.toHaveBeenCalled()
  })

  it('com a conversa respondendo, a decisão espera (409) sem executar', async () => {
    mocks.sessionRunning = true
    await expect(decideAction(ACTION, 'confirm', identity)).rejects.toMatchObject({ status: 409, code: 'ASSISTANT_SESSION_BUSY' })
    expect(mocks.runAppTool).not.toHaveBeenCalled()
  })

  it('falha inesperada na execução (segredo ilegível): a ação vira "não deu certo", nunca fica presa', async () => {
    mocks.decryptFails = true
    const outcome = await decideAction(ACTION, 'confirm', identity)
    expect(outcome.status).toBe('failed')
    expect(mocks.pending!.status).toBe('failed')
    expect(mocks.partStatus.at(-1)).toBe('failed')
  })
})

describe('confirmação de ferramenta de MCP externo', () => {
  const mcpPending = () => ({ ...mocks.pending!, toolName: 'mcp_servico_apagar', input: JSON.stringify({ v: JSON.stringify({ input: { alvo: 'x' }, mcp: { serverId: 'eeeeeeeeeeeeeeeeeeeeeeee', original: 'apagar' } }) }) })

  it('perfil ainda liberado e ferramenta ainda no servidor: executa', async () => {
    mocks.pending = mcpPending()
    expect((await decideAction(ACTION, 'confirm', identity)).status).toBe('confirmed')
    expect(mocks.callMcpTool).toHaveBeenCalledWith(expect.objectContaining({ name: 'Serviço' }), 'apagar', { alvo: 'x' })
  })

  it('perfil removido da lista do servidor depois do pedido: FORBIDDEN, sem executar', async () => {
    mocks.pending = mcpPending()
    mocks.roles = ['r2']
    const outcome = await decideAction(ACTION, 'confirm', identity)
    expect(outcome).toMatchObject({ status: 'failed', result: { code: 'FORBIDDEN' } })
    expect(mocks.callMcpTool).not.toHaveBeenCalled()
  })

  it('ferramenta que saiu do servidor: não executa', async () => {
    mocks.pending = mcpPending()
    mocks.server = { ...mocks.server!, tools: [{ name: 'outra' }] }
    expect((await decideAction(ACTION, 'confirm', identity)).result?.code).toBe('NOT_FOUND')
    expect(mocks.callMcpTool).not.toHaveBeenCalled()
  })
})
