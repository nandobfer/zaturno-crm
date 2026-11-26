import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Types } from 'mongoose'

const mocks = vi.hoisted(() => ({ conversation: null as Record<string, unknown> | null, numberFilter: vi.fn(), number: null as Record<string, unknown> | null, last: null as Record<string, unknown> | null, mark: vi.fn(), filter: vi.fn() }))

vi.mock('@/lib/db/models/WhatsAppWebInstance', async () => (await import('../../../helpers/whatsapp-web')).noWebInstancesMock())
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/db/models/WhatsAppNumber', () => ({ WhatsAppNumber: { findOne: (filter: unknown) => (mocks.numberFilter(filter), { lean: async () => mocks.number }) } }))
vi.mock('@/lib/db/models/Conversation', () => ({ Conversation: { findOne: () => ({ select: () => ({ lean: async () => mocks.conversation }) }) } }))
vi.mock('@/lib/db/models/Message', () => ({
  Message: { findOne: (filter: unknown) => (mocks.filter(filter), { sort: () => ({ select: () => ({ lean: async () => mocks.last }) }) }) },
}))
vi.mock('@/features/whatsapp/numbers/credentials', () => ({ credentialsOf: (doc: unknown) => (doc ? { phoneNumberId: 'P1', accessToken: 't' } : null) }))
vi.mock('@/features/whatsapp/meta/read-receipt', () => ({ markMessageRead: mocks.mark }))

import { sendReadReceiptOnOpen } from '@/features/whatsapp/inbound/read-on-open'

const COMPANY = new Types.ObjectId()
const CONVERSATION = new Types.ObjectId()
const NUMBER = new Types.ObjectId()

beforeEach(() => {
  vi.clearAllMocks()
  mocks.conversation = { whatsappNumberId: NUMBER }
  mocks.number = { companyId: COMPANY, confirmacaoLeitura: 'ao_abrir' }
  mocks.last = { canalMessageId: 'wamid.IN' }
  mocks.mark.mockResolvedValue(true)
})

describe('confirmação de leitura "Ao abrir a conversa"', () => {
  it('marca como lida a última mensagem recebida (até 30 dias), sem "digitando"', async () => {
    expect(await sendReadReceiptOnOpen(String(COMPANY), CONVERSATION)).toBe(true)
    expect(mocks.mark).toHaveBeenCalledWith({ phoneNumberId: 'P1', accessToken: 't' }, 'wamid.IN', false)
    expect(mocks.filter).toHaveBeenCalledWith(expect.objectContaining({ companyId: COMPANY, conversationId: CONVERSATION, direcao: 'entrada', enviadaEm: { $gte: expect.any(Date) } }))
    // ZC-37: a configuração e as credenciais são as do número DA CONVERSA, filtrado pela empresa.
    expect(mocks.numberFilter).toHaveBeenCalledWith({ _id: NUMBER, companyId: COMPANY })
  })

  it('ZC-37: conversa sem número ou número desativado não confirma a leitura', async () => {
    mocks.conversation = { whatsappNumberId: null }
    expect(await sendReadReceiptOnOpen(String(COMPANY), CONVERSATION)).toBe(false)
    mocks.conversation = { whatsappNumberId: NUMBER }
    mocks.number = { companyId: COMPANY, confirmacaoLeitura: 'ao_abrir', ativo: false }
    expect(await sendReadReceiptOnOpen(String(COMPANY), CONVERSATION)).toBe(false)
    expect(mocks.mark).not.toHaveBeenCalled()
  })

  it('outra escolha da empresa, sem número ou sem mensagem recebida: não envia nada; falha da Meta não lança', async () => {
    mocks.number = { companyId: COMPANY, confirmacaoLeitura: 'ao_receber' }
    expect(await sendReadReceiptOnOpen(String(COMPANY), CONVERSATION)).toBe(false)
    mocks.number = null
    expect(await sendReadReceiptOnOpen(String(COMPANY), CONVERSATION)).toBe(false)
    mocks.number = { companyId: COMPANY, confirmacaoLeitura: 'ao_abrir' }
    mocks.last = null
    expect(await sendReadReceiptOnOpen(String(COMPANY), CONVERSATION)).toBe(false)
    expect(mocks.mark).not.toHaveBeenCalled()
    mocks.last = { canalMessageId: 'wamid.IN' }
    mocks.mark.mockRejectedValue(new Error('Meta fora'))
    expect(await sendReadReceiptOnOpen(String(COMPANY), CONVERSATION)).toBe(false)
  })
})
