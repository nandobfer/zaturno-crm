import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Types } from 'mongoose'

const mocks = vi.hoisted(() => ({
  updateOne: vi.fn(),
  findOneAndUpdate: vi.fn(),
  find: vi.fn(),
  companies: vi.fn(),
  recordAudit: vi.fn(),
  recordConversationEvent: vi.fn(),
  publishConversationOwnership: vi.fn(),
  sendToBolsao: vi.fn(),
  reassignOpenLeads: vi.fn(),
}))

const chain = (value: () => unknown) => {
  const query = { select: () => query, limit: () => query, lean: () => Promise.resolve(value()) }
  return query
}

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ error: vi.fn(), warn: vi.fn(), info: vi.fn() }) }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/lib/db/models/Company', () => ({ Company: { find: () => chain(() => mocks.companies()) } }))
vi.mock('@/lib/db/models/Conversation', () => ({
  Conversation: {
    updateOne: mocks.updateOne,
    findOneAndUpdate: (...a: unknown[]) => chain(() => mocks.findOneAndUpdate(...a)),
    find: (...a: unknown[]) => chain(() => mocks.find(...a)),
  },
}))
vi.mock('@/features/conversations/services/conversation-events', () => ({ publishConversationOwnership: mocks.publishConversationOwnership, recordConversationEvent: mocks.recordConversationEvent }))
vi.mock('@/features/conversations/services/conversation-assignment', () => ({ sendToBolsao: mocks.sendToBolsao }))
vi.mock('@/features/conversations/services/portfolio-effects', () => ({ reassignOpenLeads: mocks.reassignOpenLeads, SYSTEM_ACTOR: { userId: 'system' } }))

import { expireCampaignReservation, fulfillCampaignReservation, reserveForCampaign, runCampaignReservations, startCampaignReservation } from '@/features/conversations/services/campaign-reservation'

const COMPANY = new Types.ObjectId('aaaaaaaaaaaaaaaaaaaaaaaa')
const MARIA = new Types.ObjectId('e0000000000000000000000e')
const GESTOR = 'f0000000000000000000000f'
const CAMPAIGN = new Types.ObjectId('c1000000000000000000000c')
const CONVERSATION = new Types.ObjectId('c2000000000000000000000c')
const CLIENT = new Types.ObjectId('c3000000000000000000000c')
const CONTACT = new Types.ObjectId('c4000000000000000000000c')
const NOW = new Date('2026-11-09T15:00:00.000Z')

const conversation = (over: Record<string, unknown> = {}) =>
  ({ _id: CONVERSATION, companyId: COMPANY, clientId: CLIENT, contactId: CONTACT, responsavelId: MARIA, naoLidas: [{ userId: MARIA, total: 2 }], reservaCampanha: { userId: MARIA, campanhaId: CAMPAIGN, horas: 24, ate: new Date('2026-11-09T12:00:00.000Z') }, ...over }) as never

beforeEach(() => {
  vi.clearAllMocks()
  mocks.updateOne.mockResolvedValue({ modifiedCount: 1 })
  mocks.findOneAndUpdate.mockImplementation(() => ({ ...(conversation() as object), responsavelId: null, reservaCampanha: null }))
})

describe('Reserva da conversa da campanha (issue #245)', () => {
  it('o envio reserva a conversa para quem a recebeu, sem prazo correndo', async () => {
    await expect(reserveForCampaign(CONVERSATION, { userId: String(MARIA), campanhaId: CAMPAIGN, horas: 24 })).resolves.toBe(true)
    const [filter, update] = mocks.updateOne.mock.calls[0]!
    expect(filter).toMatchObject({ _id: CONVERSATION, responsavelId: MARIA, reservaCampanha: null })
    expect(update.$set.reservaCampanha).toMatchObject({ userId: MARIA, campanhaId: CAMPAIGN, horas: 24, ate: null })
  })

  it('a primeira resposta do cliente começa o prazo; as seguintes não reiniciam', async () => {
    const receivedAt = new Date('2026-11-09T10:00:00.000Z')
    await expect(startCampaignReservation(conversation({ reservaCampanha: { userId: MARIA, campanhaId: CAMPAIGN, horas: 24, ate: null } }), receivedAt)).resolves.toBe(true)
    expect(mocks.updateOne.mock.calls[0]![1]).toEqual({ $set: { 'reservaCampanha.ate': new Date('2026-11-10T10:00:00.000Z') } })
    mocks.updateOne.mockClear()
    await expect(startCampaignReservation(conversation(), receivedAt)).resolves.toBe(false)
    await expect(startCampaignReservation(conversation({ reservaCampanha: null }), receivedAt)).resolves.toBe(false)
    expect(mocks.updateOne).not.toHaveBeenCalled()
  })

  it('só a mensagem da própria vendedora reservada cumpre a reserva', async () => {
    await fulfillCampaignReservation(String(COMPANY), CONVERSATION, String(MARIA))
    expect(mocks.updateOne.mock.calls[0]![0]).toMatchObject({ _id: CONVERSATION, companyId: String(COMPANY), 'reservaCampanha.userId': MARIA })
    expect(mocks.updateOne.mock.calls[0]![1]).toEqual({ $set: { reservaCampanha: null } })
    // Gestor respondendo: o filtro é pela vendedora, então a reserva do gestor não casa.
    mocks.updateOne.mockResolvedValueOnce({ modifiedCount: 0 })
    await expect(fulfillCampaignReservation(String(COMPANY), CONVERSATION, GESTOR)).resolves.toBe(false)
    expect(String(mocks.updateOne.mock.calls[1]![0]['reservaCampanha.userId'])).toBe(GESTOR)
  })

  it('vencida sem resposta dela: Bolsão "reserva_vencida", lead dela sem responsável, pendências na fila; a carteira não muda', async () => {
    await expect(expireCampaignReservation(conversation(), NOW)).resolves.toBe(true)
    const [filter, update] = mocks.findOneAndUpdate.mock.calls[0]!
    expect(filter).toMatchObject({ _id: CONVERSATION, responsavelId: MARIA, 'reservaCampanha.userId': MARIA })
    expect(update.$set).toMatchObject({ responsavelId: null, reservaCampanha: null, naoLidas: [{ userId: null, total: 2 }] })
    expect(mocks.recordConversationEvent).toHaveBeenCalledWith(expect.objectContaining({ tipo: 'devolvida', dados: { motivo: 'reserva_vencida', responsavelId: String(MARIA) } }))
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'Conversa', acao: 'ATRIBUIR', userId: 'system' }))
    expect(mocks.publishConversationOwnership).toHaveBeenCalledWith(expect.anything(), 'conversation-released')
    expect(mocks.sendToBolsao).toHaveBeenCalledWith(expect.anything(), 'reserva_vencida', 'campanha')
    expect(mocks.reassignOpenLeads).toHaveBeenCalledWith(String(COMPANY), { clientId: CLIENT, contactId: CONTACT }, null, { userId: 'system' }, { onlyFrom: String(MARIA) })
  })

  it('antes do prazo nada muda', async () => {
    await expect(expireCampaignReservation(conversation({ reservaCampanha: { userId: MARIA, campanhaId: CAMPAIGN, horas: 24, ate: new Date('2026-11-09T18:00:00.000Z') } }), NOW)).resolves.toBe(false)
    expect(mocks.findOneAndUpdate).not.toHaveBeenCalled()
    expect(mocks.updateOne).not.toHaveBeenCalled()
  })

  it('conversa já com outra pessoa (transferida ou assumida): só a reserva é limpa', async () => {
    await expect(expireCampaignReservation(conversation({ responsavelId: new Types.ObjectId(GESTOR) }), NOW)).resolves.toBe(false)
    expect(mocks.updateOne.mock.calls[0]![1]).toEqual({ $set: { reservaCampanha: null } })
    expect(mocks.findOneAndUpdate).not.toHaveBeenCalled()
    expect(mocks.sendToBolsao).not.toHaveBeenCalled()
  })

  it('ela respondeu no meio do caminho (gravação condicional falha): nada vai ao Bolsão', async () => {
    mocks.findOneAndUpdate.mockImplementation(() => null)
    await expect(expireCampaignReservation(conversation(), NOW)).resolves.toBe(false)
    expect(mocks.sendToBolsao).not.toHaveBeenCalled()
    expect(mocks.reassignOpenLeads).not.toHaveBeenCalled()
  })

  it('rotina: por empresa, só as reservas vencidas', async () => {
    mocks.companies.mockReturnValue([{ _id: COMPANY }])
    mocks.find.mockReturnValueOnce([conversation()]).mockReturnValue([])
    await expect(runCampaignReservations(NOW)).resolves.toBe('Conversas ao Bolsão por reserva vencida: 1')
    expect(mocks.find.mock.calls[0]![0]).toMatchObject({ companyId: COMPANY, 'reservaCampanha.ate': { $ne: null, $lte: NOW } })
  })
})
