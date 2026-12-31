import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { Types } from 'mongoose'

const mocks = vi.hoisted(() => ({
  requireCompany: vi.fn(),
  conversation: null as Record<string, unknown> | null,
  contact: null as Record<string, unknown> | null,
  convFindOneAndUpdate: vi.fn(),
  convUpdateOne: vi.fn(),
  convDeleteOne: vi.fn(),
  messageCreate: vi.fn(),
  messageUpdateOne: vi.fn(),
  messageFindOneAndUpdate: vi.fn(),
  messageFindOne: vi.fn(),
  messageUpdateMany: vi.fn(),
  contactUpdateOne: vi.fn(),
  contactDeleteOne: vi.fn(),
  clientFindOne: vi.fn(),
  sendOutbound: vi.fn(),
  events: vi.fn(),
  recordAudit: vi.fn(),
  attachLead: vi.fn(),
  number: { ativo: true } as Record<string, unknown> | null,
  existingConversations: [] as Array<Record<string, unknown>>,
  spendState: vi.fn(),
}))

const chain = (value: unknown) => {
  const query = { select: () => query, sort: () => query, limit: () => query, lean: () => Promise.resolve(typeof value === 'function' ? (value as () => unknown)() : value) }
  return query
}

vi.mock('@/lib/db/models/WhatsAppWebInstance', async () => (await import('../../helpers/whatsapp-web')).noWebInstancesMock())
vi.mock('@/lib/auth/server', () => ({ requireCompany: mocks.requireCompany }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/features/funnel/services/lead-link-service', () => ({ attachContactLeadToClient: mocks.attachLead }))
// Jornada publicitária (ZC-93): coberta em __tests__/features/marketing.
vi.mock('@/features/marketing/services/journey-merge', () => ({ carryErasure: vi.fn(), mergeContactMarketing: vi.fn(), mergeConversationJourney: vi.fn() }))
vi.mock('@/features/whatsapp/outbound', () => ({ sendOutbound: mocks.sendOutbound, WHATSAPP_NOT_CONFIGURED: 'WHATSAPP_NOT_CONFIGURED' }))
vi.mock('@/features/conversations/services/conversation-events', () => ({
  publishConversationUpdated: vi.fn(),
  publishToConversation: vi.fn(),
  publishConversationOwnership: vi.fn(),
  recordConversationEvent: mocks.events,
}))
vi.mock('@/features/sales-agent/services/session-service', () => ({ onConversationTaken: vi.fn() }))
vi.mock('@/lib/db/models/Conversation', () => ({
  Conversation: {
    findOne: (filter: Record<string, unknown>) =>
      chain(() => {
        // Conversa do contato-alvo num número (vincular contato, ZC-37): procurada pelo contactId do cliente existente.
        if (filter.contactId && filter.contactId !== mocks.conversation?.contactId) return mocks.existingConversations.find((item) => String(item.whatsappNumberId) === String(filter.whatsappNumberId)) ?? null
        return mocks.conversation ? { ...mocks.conversation, __filter: filter } : null
      }),
    find: () => chain(() => (mocks.conversation ? [mocks.conversation] : [])),
    exists: vi.fn(async () => mocks.conversation),
    findById: () => chain(() => mocks.conversation),
    findOneAndUpdate: (...a: unknown[]) => chain(() => mocks.convFindOneAndUpdate(...a)),
    updateOne: mocks.convUpdateOne,
    deleteOne: mocks.convDeleteOne,
  },
}))
vi.mock('@/lib/db/models/Contact', () => ({
  Contact: {
    findOne: (filter: Record<string, unknown>) => chain(() => (filter.celular ? null : mocks.contact)),
    updateOne: mocks.contactUpdateOne,
    deleteOne: mocks.contactDeleteOne,
    exists: vi.fn(async () => null),
  },
}))
vi.mock('@/lib/db/models/Client', () => ({
  Client: { exists: vi.fn(async () => null), findOne: (...a: unknown[]) => chain(() => mocks.clientFindOne(...a)), updateOne: vi.fn(async () => ({ modifiedCount: 1 })) },
}))
vi.mock('@/lib/db/models/Message', () => ({
  Message: {
    create: mocks.messageCreate,
    updateOne: mocks.messageUpdateOne,
    findOneAndUpdate: (...a: unknown[]) => chain(() => mocks.messageFindOneAndUpdate(...a)),
    findOne: (...a: unknown[]) => chain(() => mocks.messageFindOne(...a)),
    updateMany: mocks.messageUpdateMany,
  },
}))
vi.mock('@/lib/db/models/ConversationEvent', () => ({ ConversationEvent: { updateMany: vi.fn() } }))
vi.mock('@/lib/db/models/WhatsAppNumber', () => ({ WhatsAppNumber: { findOne: () => chain(() => mocks.number) } }))
// Guarda real de gasto (ZC-45); só o estado dos limites é dublado (o limite tem teste próprio em spend-guard).
vi.mock('@/features/whatsapp/costs/spend-status', () => ({ spendDecisionState: mocks.spendState }))

import { POST as sendRoute } from '@/app/api/[slug]/conversations/[id]/messages/route'
import { retryMessage, sendMessage } from '@/features/conversations/services/send-service'
import { linkContact, releaseConversation, takeConversation } from '@/features/conversations/services/conversation-service'
import { conversationScopeFilter } from '@/features/conversations/services/conversation-access'
import { AuthorizationError } from '@/lib/auth/errors'
import { companyCtx, IDS, makeCompany, makeRoleRow, makeUser, vinculo } from '../../helpers/auth'
import { buildAuthContext, buildCompanyContext } from '@/lib/auth/context'
import { getBootstrapRolePermissions } from '@/lib/permissions/bootstrap-roles'

const CONV = 'c0000000000000000000000c'
const NUMBER = 'abababababababababababab'
const future = new Date(Date.now() + 3_600_000)

beforeEach(() => {
  vi.clearAllMocks()
  mocks.conversation = { _id: CONV, companyId: IDS.companyA, contactId: 'ct1', clientId: 'cl1', filialId: IDS.branch1, responsavelId: IDS.user, janelaExpiraEm: future, naoLidas: [], whatsappNumberId: NUMBER }
  mocks.number = { ativo: true }
  mocks.existingConversations = []
  mocks.contact = { _id: 'ct1', companyId: IDS.companyA, clientId: 'cl1', celular: '5541999990000', whatsappValido: true, optOutEm: null }
  mocks.messageCreate.mockImplementation(async (doc: Record<string, unknown>) => ({ toObject: () => ({ ...doc, _id: 'm0000000000000000000000m' }) }))
  mocks.messageFindOneAndUpdate.mockImplementation((_f: unknown, update: { $set: Record<string, unknown> }) => ({ _id: 'm0000000000000000000000m', direcao: 'saida', autor: 'usuario', tipo: 'text', conteudo: {}, enviadaEm: new Date(), ...update.$set }))
  const allowed = { escopo: 'empresa', numeroId: null, consumo: 0, limites: { plano: null, empresa: null, numero: null }, atingido: false, aoAtingir: 'so_avisar', acaoEfetiva: 'so_avisar' }
  mocks.spendState.mockResolvedValue({ empresa: allowed, numeros: [], plano: { nome: 'Lua', limite: null }, forNumber: () => allowed })
})

describe('envio pelo canal WhatsApp', () => {
  it('status enviando → enviada com providerMessageId', async () => {
    mocks.sendOutbound.mockResolvedValue({ status: 'sent', providerMessageId: 'wamid.X' })
    const msg = await sendMessage(companyCtx(['vendedor']), CONV, { tipo: 'text', texto: 'Olá!' })
    expect(mocks.messageCreate).toHaveBeenCalledWith(expect.objectContaining({ status: 'enviando', companyId: IDS.companyA }))
    expect(msg.status).toBe('enviada')
    expect(mocks.messageFindOneAndUpdate.mock.calls[0]![1].$set).toMatchObject({ status: 'enviada', canalMessageId: 'wamid.X' })
    // ZC-37: a resposta sai pelo número da conversa, gravado na mensagem.
    expect(mocks.sendOutbound.mock.calls[0]![0]).toMatchObject({ to: '5541999990000', payload: { type: 'text', text: 'Olá!' }, whatsappNumberId: NUMBER })
    expect(mocks.messageCreate).toHaveBeenCalledWith(expect.objectContaining({ whatsappNumberId: NUMBER }))
  })

  it('ZC-37: número da conversa desativado ou removido, ou conversa sem número → 409 sem gravar nem enviar', async () => {
    mocks.number = { ativo: false }
    await expect(sendMessage(companyCtx(['vendedor']), CONV, { tipo: 'text', texto: 'x' })).rejects.toMatchObject({
      status: 409,
      code: 'WHATSAPP_NUMBER_INACTIVE',
      message: 'O número desta conversa está desativado. Ative-o em Configurações › WhatsApp para responder.',
    })
    mocks.number = null
    await expect(sendMessage(companyCtx(['vendedor']), CONV, { tipo: 'text', texto: 'x' })).rejects.toMatchObject({ status: 409, code: 'WHATSAPP_NOT_CONFIGURED', message: 'O número desta conversa foi removido.' })
    mocks.conversation = { ...mocks.conversation!, whatsappNumberId: null }
    await expect(sendMessage(companyCtx(['vendedor']), CONV, { tipo: 'text', texto: 'x' })).rejects.toMatchObject({ status: 409, code: 'WHATSAPP_NOT_CONFIGURED' })
    expect(mocks.messageCreate).not.toHaveBeenCalled()
    expect(mocks.sendOutbound).not.toHaveBeenCalled()
  })

  it('entregue/lida que chegou antes da resposta do envio não volta para enviada', async () => {
    mocks.sendOutbound.mockResolvedValue({ status: 'sent', providerMessageId: 'wamid.X', outboundMessageId: 'ob1' })
    // 1ª gravação é condicionada a `status: "enviando"`: já está "lida" → não casa.
    mocks.messageFindOneAndUpdate.mockImplementation((filter: Record<string, unknown>, update: { $set: Record<string, unknown> }) =>
      filter.status === 'enviando' ? null : { _id: 'm0000000000000000000000m', direcao: 'saida', autor: 'usuario', tipo: 'text', conteudo: {}, enviadaEm: new Date(), status: 'lida', ...update.$set },
    )
    const msg = await sendMessage(companyCtx(['vendedor']), CONV, { tipo: 'text', texto: 'Olá!' })
    expect(msg.status).toBe('lida')
    expect(mocks.messageFindOneAndUpdate.mock.calls[1]![1].$set).toEqual({ canalMessageId: 'wamid.X', outboundMessageId: 'ob1' })
  })

  it('tempo-limite/recusa → falha com erro e pílula de falha', async () => {
    mocks.sendOutbound.mockResolvedValue({ status: 'failed', errorCode: 'CHANNEL_UNAVAILABLE', errorMessage: 'Tempo-limite de 30 s excedido', retryable: true })
    const msg = await sendMessage(companyCtx(['vendedor']), CONV, { tipo: 'text', texto: 'Olá!' })
    expect(msg.status).toBe('falha')
    expect(msg.erro).toMatchObject({ retryable: true })
    expect(mocks.events).toHaveBeenCalledWith(expect.objectContaining({ tipo: 'falha_envio' }))
  })

  it('reenviar usa novo idempotencyKey e NÃO cria outra mensagem', async () => {
    mocks.messageFindOne.mockReturnValue({ _id: 'm0000000000000000000000m', status: 'falha', autor: 'usuario', tipo: 'text', conteudo: { texto: 'Olá!' }, enviadaEm: new Date() })
    mocks.sendOutbound.mockResolvedValue({ status: 'sent', providerMessageId: 'wamid.Y' })
    await retryMessage(companyCtx(['vendedor']), CONV, 'd0000000000000000000000d')
    mocks.messageFindOne.mockReturnValue({ _id: 'm0000000000000000000000m', status: 'falha', autor: 'usuario', tipo: 'text', conteudo: { texto: 'Olá!' }, enviadaEm: new Date() })
    await retryMessage(companyCtx(['vendedor']), CONV, 'd0000000000000000000000d')
    expect(mocks.messageCreate).not.toHaveBeenCalled()
    const keys = mocks.sendOutbound.mock.calls.map(([arg]) => arg.idempotencyKey)
    expect(new Set(keys).size).toBe(2)
  })

  it('conversa assumida por outro bloqueia o envio (409)', async () => {
    mocks.conversation = { ...mocks.conversation!, responsavelId: 'eeeeeeeeeeeeeeeeeeeeeeee' }
    await expect(sendMessage(companyCtx(['vendedor']), CONV, { tipo: 'text', texto: 'x' })).rejects.toMatchObject({ status: 409, code: 'BLOCKED_ASSUMIDA_OUTRO' })
    expect(mocks.sendOutbound).not.toHaveBeenCalled()
  })

  it('rota: slug inexistente → 404; sem permissão de responder → 403', async () => {
    const req = () => new NextRequest('http://x', { method: 'POST', body: JSON.stringify({ tipo: 'text', texto: 'oi' }) })
    const params = { params: Promise.resolve({ slug: 'acme', id: CONV }) }
    mocks.requireCompany.mockRejectedValueOnce(new AuthorizationError(404))
    expect((await sendRoute(req(), params)).status).toBe(404)
    // Perfil sem "Responder conversas" (a Diretoria inicial já responde).
    const semResponder = makeRoleRow('diretoria', { permissoes: getBootstrapRolePermissions('diretoria').filter((key) => !key.startsWith('conversations.reply')) })
    mocks.requireCompany.mockResolvedValueOnce(buildCompanyContext(buildAuthContext(makeUser([], [vinculo(IDS.companyA, [IDS.branch1])], { cargos: [semResponder] })), makeCompany()))
    expect((await sendRoute(req(), params)).status).toBe(403)
  })

  it('escopo: Vendedor vê conversas da filial que são suas ou sem responsável; conversa sem filial fica fora', async () => {
    const filter = await conversationScopeFilter(companyCtx(['vendedor']))
    expect(String(filter.companyId)).toBe(IDS.companyA)
    expect((filter.filialId as { $in: unknown[] }).$in.map(String)).toEqual([IDS.branch1])
    expect((filter.responsavelId as { $in: unknown[] }).$in.map((v) => (v === null ? null : String(v)))).toEqual([IDS.user, null])
    expect(await conversationScopeFilter(companyCtx(['diretoria']))).toEqual({ companyId: new Types.ObjectId(IDS.companyA) })
  })
})

describe('assumir e devolver', () => {
  it('assumir só se estiver sem responsável', async () => {
    mocks.conversation = { ...mocks.conversation!, responsavelId: null }
    mocks.convFindOneAndUpdate.mockReturnValue({ ...mocks.conversation, responsavelId: IDS.user, naoLidas: [{ userId: null, total: 2 }] })
    await takeConversation(companyCtx(['vendedor']), CONV)
    expect(mocks.convFindOneAndUpdate.mock.calls[0]![0]).toMatchObject({ responsavelId: null })
    expect(mocks.events).toHaveBeenCalledWith(expect.objectContaining({ tipo: 'assumida' }))

    mocks.convFindOneAndUpdate.mockReturnValue(null)
    mocks.conversation = { ...mocks.conversation, responsavelId: null }
    await expect(takeConversation(companyCtx(['vendedor']), CONV)).rejects.toMatchObject({ status: 409 })
  })

  it('só quem assumiu devolve', async () => {
    mocks.conversation = { ...mocks.conversation!, responsavelId: 'eeeeeeeeeeeeeeeeeeeeeeee' }
    await expect(releaseConversation(companyCtx(['gerente']), CONV)).rejects.toMatchObject({ status: 409, code: 'NOT_OWNER' })
    mocks.conversation = { ...mocks.conversation, responsavelId: IDS.user }
    mocks.convFindOneAndUpdate.mockReturnValue({ ...mocks.conversation, responsavelId: null })
    await releaseConversation(companyCtx(['gerente']), CONV)
    expect(mocks.events).toHaveBeenCalledWith(expect.objectContaining({ tipo: 'devolvida' }))
  })
})

describe('vincular contato não identificado', () => {
  beforeEach(() => {
    mocks.contactUpdateOne.mockResolvedValue({ matchedCount: 1 })
    mocks.contactDeleteOne.mockResolvedValue({ deletedCount: 1 })
  })

  it('preserva a conversa, aplica a filial do cliente e leva o lead do contato ao cliente (só "Vincular")', async () => {
    mocks.attachLead.mockResolvedValue({ leadId: 'lead-1', mesclado: false })
    mocks.contact = { _id: 'ct1', companyId: IDS.companyA, clientId: null, celular: '5541999990000' }
    mocks.conversation = { ...mocks.conversation!, clientId: null, filialId: null }
    mocks.clientFindOne.mockReturnValue({ _id: 'cl9', companyId: IDS.companyA, filialId: IDS.branch1, vendedorId: null, razaoSocial: 'Acme', optOut: null })
    const result = await linkContact(companyCtx(['gerente']), 'a0000000000000000000000a', { clientId: 'f0000000000000000000000f' })
    expect(result).toEqual({ clientId: 'cl9', conversationId: CONV, leadId: 'lead-1', leadMesclado: false })
    expect(mocks.attachLead).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ contactId: 'ct1', targetContactId: 'ct1', converter: false }))
    expect(mocks.contactUpdateOne.mock.calls[0]![1].$set).toMatchObject({ clientId: 'cl9', filialId: IDS.branch1 })
    expect(mocks.convUpdateOne).toHaveBeenCalledWith({ _id: CONV }, { $set: expect.objectContaining({ clientId: 'cl9', filialId: IDS.branch1 }) }, { session: undefined })
    expect(mocks.convDeleteOne).not.toHaveBeenCalled()
  })

  it('"Vincular e converter em lead" repassa a conversão; o toast informa a mescla', async () => {
    mocks.attachLead.mockResolvedValue({ leadId: 'lead-cliente', mesclado: true })
    mocks.contact = { _id: 'ct1', companyId: IDS.companyA, clientId: null, celular: '5541999990000' }
    mocks.conversation = { ...mocks.conversation!, clientId: null, filialId: null }
    mocks.clientFindOne.mockReturnValue({ _id: 'cl9', companyId: IDS.companyA, filialId: IDS.branch1, vendedorId: null, razaoSocial: 'Acme', optOut: null })
    const result = await linkContact(companyCtx(['gerente']), 'a0000000000000000000000a', { clientId: 'f0000000000000000000000f', converterEmLead: true })
    expect(mocks.attachLead).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ converter: true }))
    expect(result).toMatchObject({ leadId: 'lead-cliente', leadMesclado: true })
  })

  it('ZC-37: cliente com contato do mesmo celular: a conversa do MESMO número é unida à existente', async () => {
    mocks.attachLead.mockResolvedValue({ leadId: null, mesclado: false })
    mocks.contact = { _id: 'ct1', companyId: IDS.companyA, clientId: null, celular: '5541999990000' }
    mocks.conversation = { ...mocks.conversation!, clientId: null, filialId: null }
    mocks.clientFindOne.mockReturnValue({ _id: 'cl9', companyId: IDS.companyA, filialId: IDS.branch1, vendedorId: null, razaoSocial: 'Acme', optOut: null })
    const { Contact } = await import('@/lib/db/models/Contact')
    const spy = vi.spyOn(Contact, 'findOne').mockImplementation(((filter: Record<string, unknown>) => chain(() => (filter.celular ? { _id: 'ct-existente', clientId: 'cl9' } : mocks.contact))) as never)
    mocks.existingConversations = [{ _id: 'conv-mesmo-numero', contactId: 'ct-existente', whatsappNumberId: NUMBER }]
    const result = await linkContact(companyCtx(['gerente']), 'a0000000000000000000000a', { clientId: 'f0000000000000000000000f' })
    expect(mocks.convDeleteOne).toHaveBeenCalledWith({ _id: CONV }, expect.anything())
    expect(result.conversationId).toBe('conv-mesmo-numero')
    // Conversa de outro número: só troca de contato, nada é apagado.
    vi.clearAllMocks()
    mocks.existingConversations = [{ _id: 'conv-outro-numero', contactId: 'ct-existente', whatsappNumberId: 'cdcdcdcdcdcdcdcdcdcdcdcd' }]
    mocks.attachLead.mockResolvedValue({ leadId: null, mesclado: false })
    mocks.clientFindOne.mockReturnValue({ _id: 'cl9', companyId: IDS.companyA, filialId: IDS.branch1, vendedorId: null, razaoSocial: 'Acme', optOut: null })
    const other = await linkContact(companyCtx(['gerente']), 'a0000000000000000000000a', { clientId: 'f0000000000000000000000f' })
    expect(mocks.convDeleteOne).not.toHaveBeenCalled()
    expect(mocks.convUpdateOne).toHaveBeenCalledWith({ _id: CONV }, { $set: { contactId: 'ct-existente' } }, expect.anything())
    expect(other.conversationId).toBe(CONV)
    spy.mockRestore()
  })

  it('outra pessoa vinculou o contato no meio do caminho → 409, sem tocar na conversa nem no lead', async () => {
    mocks.contact = { _id: 'ct1', companyId: IDS.companyA, clientId: null, celular: '5541999990000' }
    mocks.conversation = { ...mocks.conversation!, clientId: null, filialId: null }
    mocks.clientFindOne.mockReturnValue({ _id: 'cl9', companyId: IDS.companyA, filialId: IDS.branch1, vendedorId: null, razaoSocial: 'Acme', optOut: null })
    mocks.contactUpdateOne.mockResolvedValue({ matchedCount: 0 })
    const link = () => linkContact(companyCtx(['gerente']), 'a0000000000000000000000a', { clientId: 'f0000000000000000000000f' })
    await expect(link()).rejects.toMatchObject({ status: 409, code: 'ALREADY_LINKED' })
    expect(mocks.contactUpdateOne.mock.calls[0]![0]).toMatchObject({ _id: 'ct1', clientId: null })

    // Cliente que já tem contato com o mesmo celular: a disputa é pela remoção do contato.
    const { Contact } = await import('@/lib/db/models/Contact')
    const spy = vi.spyOn(Contact, 'findOne').mockImplementation(((filter: Record<string, unknown>) => chain(() => (filter.celular ? { _id: 'ct-existente', clientId: 'cl9' } : mocks.contact))) as never)
    mocks.contactDeleteOne.mockResolvedValue({ deletedCount: 0 })
    await expect(link()).rejects.toMatchObject({ status: 409, code: 'ALREADY_LINKED' })
    spy.mockRestore()

    expect(mocks.convUpdateOne).not.toHaveBeenCalled()
    expect(mocks.convDeleteOne).not.toHaveBeenCalled()
    expect(mocks.attachLead).not.toHaveBeenCalled()
  })

  it('contato já vinculado → 409', async () => {
    mocks.contact = { _id: 'ct1', companyId: IDS.companyA, clientId: 'cl1', celular: '5541999990000' }
    await expect(linkContact(companyCtx(['gerente']), 'a0000000000000000000000a', { clientId: 'f0000000000000000000000f' })).rejects.toMatchObject({ status: 409 })
  })
})
