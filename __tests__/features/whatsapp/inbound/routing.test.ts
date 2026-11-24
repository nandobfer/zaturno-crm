import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Types } from 'mongoose'

const mocks = vi.hoisted(() => ({
  contacts: [] as Array<Record<string, unknown>>,
  conversations: [] as Array<Record<string, unknown>>,
  contactUpsert: vi.fn(),
  conversationUpsert: vi.fn(),
  conversationFind: vi.fn(),
}))

vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }), logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/db/models/Contact', () => ({
  Contact: {
    find: () => ({ lean: async () => mocks.contacts }),
    findOneAndUpdate: (...args: unknown[]) => ({ lean: () => mocks.contactUpsert(...args) }),
  },
}))
vi.mock('@/lib/db/models/Conversation', () => ({
  Conversation: {
    // Só as conversas do número que recebeu (ZC-37).
    find: (filter: { whatsappNumberId?: unknown }) => (mocks.conversationFind(filter), { lean: async () => mocks.conversations.filter((item) => !item.whatsappNumberId || String(item.whatsappNumberId) === String(filter.whatsappNumberId)) }),
    findOneAndUpdate: (...args: unknown[]) => ({ lean: () => mocks.conversationUpsert(...args) }),
  },
}))

import { routeInboundInCompany, upsertWithRetry } from '@/features/whatsapp/inbound/routing'

const COMPANY = new Types.ObjectId()
const NUMBER_1 = new Types.ObjectId()
const NUMBER_2 = new Types.ObjectId()
const input = { companyId: COMPANY, celular: '5541999999999', displayName: 'Ana', phoneNumberId: 'P1', whatsappNumberId: NUMBER_1 }
const c1 = { _id: new Types.ObjectId(), companyId: COMPANY, updatedAt: new Date('2026-01-01') }
const c2 = { _id: new Types.ObjectId(), companyId: COMPANY, updatedAt: new Date('2026-06-01') }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.contacts = []
  mocks.conversations = []
  mocks.contactUpsert.mockImplementation(async (filter: Record<string, unknown>) => ({ _id: new Types.ObjectId(), ...filter }))
  mocks.conversationUpsert.mockImplementation(async (filter: Record<string, unknown>) => ({ _id: new Types.ObjectId(), ...filter }))
})

describe('routeInboundInCompany', () => {
  it('prefere a conversa com envio mais recente para o celular', async () => {
    const recentOutbound = { _id: 'v2', contactId: c2._id, ultimoOutboundEm: new Date('2026-05-01'), ultimaMensagemEm: new Date('2026-05-01') }
    mocks.contacts = [c1, c2]
    mocks.conversations = [{ _id: 'v1', contactId: c1._id, ultimoOutboundEm: new Date('2026-04-01'), ultimaMensagemEm: new Date('2026-07-01') }, recentOutbound]
    const result = await routeInboundInCompany(input)
    expect(result).toMatchObject({ conversation: recentOutbound, contact: c2, roteamento: { motivo: 'ultimo_outbound', phoneNumberId: 'P1' }, novoContato: false })
  })

  it('sem envio: conversa com atividade mais recente', async () => {
    mocks.contacts = [c1, c2]
    mocks.conversations = [{ _id: 'v1', contactId: c1._id, ultimaMensagemEm: new Date('2026-07-01') }, { _id: 'v2', contactId: c2._id, ultimaMensagemEm: new Date('2026-05-01') }]
    const result = await routeInboundInCompany(input)
    expect(result.roteamento.motivo).toBe('ultima_atividade')
    expect(result.contact).toBe(c1)
  })

  it('contato conhecido sem conversa: cria a conversa do contato mais recente', async () => {
    mocks.contacts = [c1, c2]
    const result = await routeInboundInCompany(input)
    expect(result.roteamento.motivo).toBe('contato_conhecido')
    expect(result.contact).toBe(c2)
    expect(mocks.conversationUpsert).toHaveBeenCalledWith({ companyId: COMPANY, contactId: c2._id, whatsappNumberId: NUMBER_1 }, expect.anything(), expect.objectContaining({ upsert: true }))
  })

  it('ZC-37: o mesmo contato por dois números → duas conversas; a do outro número não é escolhida', async () => {
    mocks.contacts = [c1]
    mocks.conversations = [{ _id: 'v-numero-2', contactId: c1._id, whatsappNumberId: NUMBER_2, ultimoOutboundEm: new Date('2026-05-01') }]
    const result = await routeInboundInCompany(input)
    expect(String(mocks.conversationFind.mock.calls[0]![0].whatsappNumberId)).toBe(String(NUMBER_1))
    expect(result.roteamento.motivo).toBe('contato_conhecido')
    expect(mocks.conversationUpsert).toHaveBeenCalledWith({ companyId: COMPANY, contactId: c1._id, whatsappNumberId: NUMBER_1 }, expect.anything(), expect.objectContaining({ upsert: true }))
    mocks.conversationUpsert.mockClear()
    const other = await routeInboundInCompany({ ...input, phoneNumberId: 'P2', whatsappNumberId: NUMBER_2 })
    expect(other.conversation).toMatchObject({ _id: 'v-numero-2' })
    expect(mocks.conversationUpsert).not.toHaveBeenCalled()
  })

  it('regressão #12: celular desconhecido vira contato não identificado sem filial (não há filial de entrada)', async () => {
    const result = await routeInboundInCompany(input)
    expect(result).toMatchObject({ novoContato: true, roteamento: { motivo: 'numero_da_empresa' } })
    expect(mocks.contactUpsert).toHaveBeenCalledWith(
      { companyId: COMPANY, celular: '5541999999999', clientId: null },
      { $setOnInsert: expect.objectContaining({ nome: 'Ana', origem: 'inbound_desconhecido', filialId: null }) },
      expect.objectContaining({ upsert: true }),
    )
  })
})

describe('upsertWithRetry', () => {
  it('repete uma vez na colisão de índice único; outros erros sobem', async () => {
    const run = vi.fn().mockRejectedValueOnce({ code: 11000 }).mockResolvedValueOnce('ok')
    expect(await upsertWithRetry(run)).toBe('ok')
    expect(run).toHaveBeenCalledTimes(2)
    await expect(upsertWithRetry(() => Promise.reject(new Error('x')))).rejects.toThrow('x')
  })
})
