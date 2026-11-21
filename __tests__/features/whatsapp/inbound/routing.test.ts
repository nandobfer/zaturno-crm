import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Types } from 'mongoose'

const mocks = vi.hoisted(() => ({
  contacts: [] as Array<Record<string, unknown>>,
  conversations: [] as Array<Record<string, unknown>>,
  contactUpsert: vi.fn(),
  conversationUpsert: vi.fn(),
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
    find: () => ({ lean: async () => mocks.conversations }),
    findOneAndUpdate: (...args: unknown[]) => ({ lean: () => mocks.conversationUpsert(...args) }),
  },
}))

import { routeInboundInCompany, upsertWithRetry } from '@/features/whatsapp/inbound/routing'

const COMPANY = new Types.ObjectId()
const FILIAL = new Types.ObjectId()
const input = { companyId: COMPANY, filialEntradaId: FILIAL, celular: '5541999999999', displayName: 'Ana', phoneNumberId: 'P1' }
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
    expect(mocks.conversationUpsert).toHaveBeenCalledWith({ companyId: COMPANY, contactId: c2._id }, expect.anything(), expect.objectContaining({ upsert: true }))
  })

  it('celular desconhecido: contato não identificado na filial de entrada da empresa', async () => {
    const result = await routeInboundInCompany(input)
    expect(result).toMatchObject({ novoContato: true, roteamento: { motivo: 'numero_da_empresa' } })
    expect(mocks.contactUpsert).toHaveBeenCalledWith(
      { companyId: COMPANY, celular: '5541999999999', clientId: null },
      { $setOnInsert: expect.objectContaining({ nome: 'Ana', origem: 'inbound_desconhecido', filialId: FILIAL }) },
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
