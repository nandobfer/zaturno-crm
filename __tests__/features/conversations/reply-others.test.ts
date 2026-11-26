import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  conversation: null as Record<string, unknown> | null,
  contact: null as Record<string, unknown> | null,
  lastOwner: null as { enviadaEm: Date } | null,
  lastPill: null as { em: Date } | null,
  messageCreate: vi.fn(),
  messageFindOneAndUpdate: vi.fn(),
  conversationFindOneAndUpdate: vi.fn(),
  sendOutbound: vi.fn(),
  recordEvent: vi.fn(),
  recordAudit: vi.fn(),
  conversationUpdateOne: vi.fn(),
  take: vi.fn(),
  spendState: vi.fn(),
}))

const spend = (empresa: Record<string, unknown>, planoLimite: number | null = null) => {
  const state = { escopo: 'empresa', numeroId: null, consumo: 0, limites: { plano: planoLimite, empresa: null, numero: null }, atingido: false, aoAtingir: 'so_avisar', acaoEfetiva: 'so_avisar', ...empresa }
  return { empresa: state, numeros: [], plano: { nome: 'Lua', limite: planoLimite }, forNumber: () => state }
}

const chain = (value: unknown) => {
  const query = { select: () => query, sort: () => query, limit: () => query, lean: () => Promise.resolve(typeof value === 'function' ? (value as () => unknown)() : value) }
  return query
}

/** Aplica o filtro de escopo de filial (`filialId: { $in }`) onde quer que ele apareça. */
function inScope(filter: unknown, doc: Record<string, unknown>): boolean {
  if (!filter || typeof filter !== 'object') return true
  return Object.entries(filter as Record<string, unknown>).every(([key, value]) => {
    if (key === 'filialId' && value && typeof value === 'object' && '$in' in value) return ((value as { $in: unknown[] }).$in ?? []).map(String).includes(String(doc.filialId))
    if (key === '$and' && Array.isArray(value)) return value.every((item) => inScope(item, doc))
    if (key === '$or' && Array.isArray(value)) return value.some((item) => inScope(item, doc))
    return true
  })
}

// Guarda real de gasto (ZC-45); só o estado dos limites é dublado.
vi.mock('@/lib/db/models/WhatsAppWebInstance', async () => (await import('../../helpers/whatsapp-web')).noWebInstancesMock())
vi.mock('@/features/whatsapp/costs/spend-status', () => ({ spendDecisionState: mocks.spendState }))
vi.mock('@/features/clients/services/client-contact', () => ({ touchClientContact: vi.fn(async () => undefined) }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), logger: { warn: vi.fn(), info: vi.fn() }, loggerFor: () => ({ info: vi.fn(), warn: vi.fn() }) }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn(), AcaoAuditoria: {}, logAuditAction: vi.fn() }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/features/users/services/user-display-names', () => ({ userDisplayNames: vi.fn(async () => new Map([['999999999999999999999999', 'Fernanda Alves']])) }))
vi.mock('@/features/whatsapp/outbound', () => ({ sendOutbound: mocks.sendOutbound, WHATSAPP_NOT_CONFIGURED: 'WHATSAPP_NOT_CONFIGURED' }))
vi.mock('@/features/conversations/services/conversation-service', () => ({ takeConversation: mocks.take }))
// Número da conversa ativo (ZC-37): o bloqueio por número tem teste próprio em conversations.test.ts.
vi.mock('@/features/conversations/services/conversation-number', () => ({ assertConversationNumberUsable: vi.fn(async () => undefined) }))
vi.mock('@/features/conversations/services/service-settings', () => ({ getPerfilNoBalao: vi.fn(async () => 'outros') }))
vi.mock('@/features/conversations/services/conversation-events', () => ({
  publishConversationUpdated: vi.fn(),
  publishToConversation: vi.fn(),
  publishConversationOwnership: vi.fn(),
  recordConversationEvent: mocks.recordEvent,
}))
vi.mock('@/lib/db/models/Conversation', () => ({
  Conversation: {
    findOne: (filter: unknown) => chain(() => (mocks.conversation && inScope(filter, mocks.conversation) ? mocks.conversation : null)),
    findById: () => chain(() => mocks.conversation),
    updateOne: mocks.conversationUpdateOne,
    findOneAndUpdate: (...args: unknown[]) => chain(() => mocks.conversationFindOneAndUpdate(...args)),
  },
}))
vi.mock('@/lib/db/models/Contact', () => ({ Contact: { findOne: () => chain(() => mocks.contact) } }))
vi.mock('@/lib/db/models/Client', () => ({ Client: { exists: vi.fn(async () => null), findOne: () => chain(null) } }))
vi.mock('@/lib/db/models/ConversationEvent', () => ({ ConversationEvent: { findOne: () => chain(() => mocks.lastPill) } }))
vi.mock('@/lib/db/models/Message', () => ({
  Message: {
    create: mocks.messageCreate,
    updateOne: vi.fn(),
    find: () => chain([]),
    findOne: () => chain(() => mocks.lastOwner),
    findOneAndUpdate: (...a: unknown[]) => chain(() => mocks.messageFindOneAndUpdate(...a)),
  },
}))

import { canTakeByReplying, retryMessage, sendMessage } from '@/features/conversations/services/send-service'
import { companyCtx, IDS, makeCompany, makeRoleRow, makeUser, vinculo } from '../../helpers/auth'
import { buildAuthContext, buildCompanyContext } from '@/lib/auth/context'
import { getBootstrapRolePermissions } from '@/lib/permissions/bootstrap-roles'

const CONV = 'c0000000000000000000000c'
const JOAO = 'f0000000000000000000000f'
const text = { tipo: 'text' as const, texto: 'Oi, aqui é a gerente' }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.conversation = {
    _id: CONV, companyId: IDS.companyA, contactId: 'ct1', clientId: 'cl1', filialId: IDS.branch1, responsavelId: JOAO,
    janelaExpiraEm: new Date(Date.now() + 3_600_000), naoLidas: [{ userId: JOAO, total: 3 }], agente: null,
  }
  mocks.contact = { _id: 'ct1', companyId: IDS.companyA, clientId: 'cl1', celular: '5541999990000', optOutEm: null }
  mocks.lastOwner = null
  mocks.lastPill = null
  mocks.messageCreate.mockImplementation(async (doc: Record<string, unknown>) => ({ toObject: () => ({ ...doc, _id: 'e0000000000000000000000e' }) }))
  mocks.messageFindOneAndUpdate.mockImplementation((_f: unknown, update: { $set: Record<string, unknown> }) => ({ _id: 'e0000000000000000000000e', direcao: 'saida', autor: 'usuario', tipo: 'text', conteudo: {}, enviadaEm: new Date(), ...(mocks.messageCreate.mock.calls[0]?.[0] ?? {}), ...update.$set }))
  mocks.conversationFindOneAndUpdate.mockImplementation((_f: unknown, update: { $set: Record<string, unknown> }) => ({ ...mocks.conversation, ...update.$set }))
  mocks.sendOutbound.mockResolvedValue({ status: 'sent', providerMessageId: 'wamid.G' })
  mocks.spendState.mockResolvedValue(spend({}))
})

describe('ZC-45: limite de gasto com WhatsApp no atendimento manual', () => {
  it('empresa em "Bloquear todos os envios" com o limite atingido: 409 antes de criar a mensagem e sem tocar na Meta', async () => {
    mocks.spendState.mockResolvedValue(spend({ consumo: 100, limites: { plano: null, empresa: 100, numero: null }, atingido: true, aoAtingir: 'bloquear_todos', acaoEfetiva: 'bloquear_todos' }))
    await expect(sendMessage(companyCtx(['gerente']), CONV, text)).rejects.toMatchObject({ status: 409, code: 'WHATSAPP_SPEND_LIMIT', message: 'O limite mensal de gasto com WhatsApp da empresa foi atingido.' })
    expect(mocks.messageCreate).not.toHaveBeenCalled()
    expect(mocks.sendOutbound).not.toHaveBeenCalled()
  })

  it('"Bloquear templates" deixa a resposta de texto na janela sair', async () => {
    mocks.spendState.mockResolvedValue(spend({ consumo: 100, limites: { plano: null, empresa: 100, numero: null }, atingido: true, aoAtingir: 'bloquear_templates', acaoEfetiva: 'bloquear_templates' }))
    await sendMessage(companyCtx(['gerente']), CONV, text)
    expect(mocks.sendOutbound).toHaveBeenCalledWith(expect.objectContaining({ origem: 'manual' }))
  })

  it('limite do plano atingido com a empresa em "Só avisar": bloqueia com PLAN_LIMIT_REACHED (R3)', async () => {
    mocks.spendState.mockResolvedValue(spend({ consumo: 50, atingido: true, acaoEfetiva: 'bloquear_todos' }, 50))
    await expect(sendMessage(companyCtx(['gerente']), CONV, text)).rejects.toMatchObject({ status: 409, code: 'PLAN_LIMIT_REACHED' })
    expect(mocks.sendOutbound).not.toHaveBeenCalled()
  })
})

describe('responder conversa assumida por outra pessoa', () => {
  it('Gerente responde a conversa do João: a mensagem sai e João continua responsável', async () => {
    const dto = await sendMessage(companyCtx(['gerente']), CONV, text)
    expect(mocks.sendOutbound).toHaveBeenCalledTimes(1)
    expect(mocks.take).not.toHaveBeenCalled()
    const created = mocks.messageCreate.mock.calls[0]![0]
    expect(created).toMatchObject({ autorPerfil: 'Gerente', porOutro: true })
    expect(dto.autorPerfil).toBe('Gerente')
    expect(dto.autorNome).toBe('Fernanda Alves')
  })

  it('registra a pílula na primeira resposta, a auditoria do envio e zera as não lidas para todos', async () => {
    await sendMessage(companyCtx(['gerente']), CONV, text)
    expect(mocks.recordEvent).toHaveBeenCalledWith(expect.objectContaining({ tipo: 'resposta_outro', dados: { perfilNome: 'Gerente' }, userId: IDS.user }))
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'Conversa', acao: 'ENVIAR', depois: expect.objectContaining({ porOutro: true, responsavelId: JOAO }) }))
    expect(mocks.conversationUpdateOne).toHaveBeenCalledWith({ _id: CONV }, { $set: { naoLidas: [] } })
  })

  it('pílula uma vez por sequência: sem nova mensagem do responsável, a segunda resposta não repete', async () => {
    mocks.lastPill = { em: new Date(Date.now() - 60_000) }
    mocks.lastOwner = { enviadaEm: new Date(Date.now() - 120_000) }
    await sendMessage(companyCtx(['gerente']), CONV, text)
    expect(mocks.recordEvent.mock.calls.some(([event]) => event.tipo === 'resposta_outro')).toBe(false)

    mocks.lastOwner = { enviadaEm: new Date(Date.now() - 30_000) }
    await sendMessage(companyCtx(['gerente']), CONV, text)
    expect(mocks.recordEvent.mock.calls.some(([event]) => event.tipo === 'resposta_outro')).toBe(true)
  })

  it('Vendedor que enxerga a conversa de outro vendedor continua bloqueado (409 BLOCKED_ASSUMIDA_OUTRO)', async () => {
    // Vendedor sem a restrição de carteira: vê a conversa do João, mas não tem a permissão nova.
    const role = makeRoleRow('vendedor', { escopos: ['empresa', 'filial'] })
    const ctx = buildCompanyContext(buildAuthContext(makeUser([], [vinculo(IDS.companyA, [IDS.branch1])], { cargos: [role] })), makeCompany())!
    expect(ctx.can('conversations.reply_others')).toBe(false)
    await expect(sendMessage(ctx, CONV, text)).rejects.toMatchObject({ status: 409, code: 'BLOCKED_ASSUMIDA_OUTRO' })
    expect(mocks.sendOutbound).not.toHaveBeenCalled()
  })

  it('perfil com a permissão desligada volta a ser bloqueado', async () => {
    const role = makeRoleRow('supervisor', { permissoes: getBootstrapRolePermissions('supervisor').filter((key) => key !== 'conversations.reply_others') })
    const ctx = buildCompanyContext(buildAuthContext(makeUser([], [vinculo(IDS.companyA, [IDS.branch1])], { cargos: [role] })), makeCompany())!
    await expect(sendMessage(ctx, CONV, text)).rejects.toMatchObject({ status: 409, code: 'BLOCKED_ASSUMIDA_OUTRO' })
  })

  it('Supervisor da filial X não responde conversa da filial Y (404)', async () => {
    mocks.conversation!.filialId = IDS.branch2
    await expect(sendMessage(companyCtx(['supervisor'], [IDS.branch1]), CONV, text)).rejects.toMatchObject({ status: 404 })
    expect(mocks.sendOutbound).not.toHaveBeenCalled()
  })

  it('opt-out e janela fechada valem também para o gerente', async () => {
    mocks.contact!.optOutEm = new Date()
    await expect(sendMessage(companyCtx(['gerente']), CONV, text)).rejects.toMatchObject({ status: 409, code: 'BLOCKED_OPT_OUT' })
    mocks.contact!.optOutEm = null
    mocks.conversation!.janelaExpiraEm = new Date(Date.now() - 1000)
    await expect(sendMessage(companyCtx(['gerente']), CONV, text)).rejects.toMatchObject({ status: 409, code: 'BLOCKED_JANELA_EXPIRADA' })
    expect(mocks.sendOutbound).not.toHaveBeenCalled()
  })

  it('responsável respondendo: sem pílula, sem auditoria extra e sem zerar as não lidas', async () => {
    mocks.conversation!.responsavelId = IDS.user
    await sendMessage(companyCtx(['vendedor']), CONV, text)
    expect(mocks.messageCreate.mock.calls[0]![0]).toMatchObject({ autorPerfil: 'Vendedor', porOutro: false })
    expect(mocks.recordEvent.mock.calls.some(([event]) => event.tipo === 'resposta_outro')).toBe(false)
    expect(mocks.recordAudit).not.toHaveBeenCalled()
    expect(mocks.conversationUpdateOne).not.toHaveBeenCalledWith({ _id: CONV }, { $set: { naoLidas: [] } })
  })

  it('quem tem a permissão nova reenvia a mensagem com falha na conversa de outra pessoa', async () => {
    mocks.messageFindOneAndUpdate.mockImplementation((_f: unknown, update: { $set: Record<string, unknown> }) => ({ _id: 'e0000000000000000000000e', direcao: 'saida', autor: 'usuario', tipo: 'text', conteudo: { texto: 'x' }, enviadaEm: new Date(), ...update.$set }))
    mocks.lastOwner = { _id: 'e0000000000000000000000e', status: 'falha', autor: 'usuario', tipo: 'text', conteudo: { texto: 'x' }, enviadaEm: new Date() } as never
    await expect(retryMessage(companyCtx(['gerente']), CONV, 'e0000000000000000000000e')).resolves.toBeTruthy()
    expect(mocks.sendOutbound).toHaveBeenCalledWith(expect.objectContaining({ origem: 'manual' }))
  })

  it('limite de gasto atingido recusa o reenvio com 409 antes de alterar a mensagem', async () => {
    const id = 'e0000000000000000000000e'
    const blocked = 'a'.repeat(24)
    const available = 'b'.repeat(24)
    const forNumber = vi.fn((id: string | null) => id === blocked
      ? { escopo: 'numero', consumo: 100, limites: { numero: 100 }, aoAtingir: 'bloquear_todos', acaoEfetiva: 'bloquear_todos' }
      : { acaoEfetiva: 'so_avisar' })
    mocks.conversation!.whatsappNumberId = blocked
    mocks.lastOwner = { _id: id, status: 'falha', autor: 'usuario', tipo: 'text', conteudo: { texto: 'x' }, enviadaEm: new Date() } as never
    mocks.spendState.mockResolvedValue({ ...spend({}), forNumber })
    await expect(retryMessage(companyCtx(['gerente']), CONV, id)).rejects.toMatchObject({ status: 409, code: 'WHATSAPP_SPEND_LIMIT' })
    expect(mocks.messageFindOneAndUpdate).not.toHaveBeenCalled()
    expect(mocks.sendOutbound).not.toHaveBeenCalled()
    mocks.conversation!.whatsappNumberId = available
    mocks.messageFindOneAndUpdate.mockImplementation((_f: unknown, update: { $set: Record<string, unknown> }) => ({ ...mocks.lastOwner!, ...update.$set }))
    await expect(retryMessage(companyCtx(['gerente']), CONV, id)).resolves.toBeTruthy()
    expect(forNumber.mock.calls).toEqual([[blocked], [available]])
  })
})

describe('Agente Vendedor atendendo', () => {
  it('quem tem a permissão nova assume ao responder, mesmo sem "Assumir e devolver"', () => {
    const diretoria = companyCtx(['diretoria'])
    expect(diretoria.can('conversations.take')).toBe(false)
    expect(canTakeByReplying(diretoria, { agente: { status: 'atendendo' } } as never)).toBe(true)
    // Fila sem o agente: continua exigindo "Assumir e devolver".
    expect(canTakeByReplying(diretoria, { agente: null } as never)).toBe(false)
  })

  it('a resposta do gerente na conversa com o agente assume a conversa (o take encerra o agente)', async () => {
    mocks.conversation!.responsavelId = null
    mocks.conversation!.agente = { status: 'atendendo' }
    mocks.take.mockImplementation(async () => {
      mocks.conversation = { ...mocks.conversation, responsavelId: IDS.user, agente: null }
    })
    await sendMessage(companyCtx(['diretoria']), CONV, text)
    expect(mocks.take).toHaveBeenCalledWith(expect.anything(), CONV)
    expect(mocks.messageCreate.mock.calls[0]![0]).toMatchObject({ porOutro: false })
  })

  it('sem o agente, quem não tem "Assumir e devolver" não responde a fila (403)', async () => {
    mocks.conversation!.responsavelId = null
    await expect(sendMessage(companyCtx(['diretoria']), CONV, text)).rejects.toMatchObject({ status: 403, code: 'TAKE_REQUIRED' })
  })
})
