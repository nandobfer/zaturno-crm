import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Types } from 'mongoose'

const mocks = vi.hoisted(() => ({ findOne: vi.fn(), find: vi.fn(), updateOne: vi.fn(), findOneAndUpdate: vi.fn(), associate: vi.fn(), redeem: vi.fn(), observe: vi.fn(), observeRecovery: vi.fn(), inbound: vi.fn() }))
const chain = (value: unknown) => {
  const query = { sort: () => query, limit: () => query, select: () => query, lean: async () => value }
  return query
}
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/db/models/Message', () => ({
  Message: { findOne: (...a: unknown[]) => chain(mocks.findOne(...a)), find: (...a: unknown[]) => chain(mocks.find(...a)), updateOne: mocks.updateOne, findOneAndUpdate: (...a: unknown[]) => chain(mocks.findOneAndUpdate(...a)) },
}))
vi.mock('@/lib/analytics/metrics', () => ({ observeOrigin: mocks.observe, observeOriginRecovery: mocks.observeRecovery }))
vi.mock('@/features/funnel/services/lead-automation', () => ({ onInboundMessage: mocks.inbound }))
vi.mock('@/features/marketing/services/attribution-service', () => ({ associateOrigin: mocks.associate }))
vi.mock('@/features/marketing/sites/services/whatsapp-reference-redemption', () => ({ redeemReference: mocks.redeem }))

import { recoverPendingOrigins, settleOrigin } from '@/features/marketing/services/recovery-service'

const COMPANY = new Types.ObjectId()
const ID = new Types.ObjectId()
const message = (marketing: Record<string, unknown> = {}) => ({
  _id: ID,
  companyId: COMPANY,
  enviadaEm: new Date(),
  // Encaminhamento do atendimento já terminado: a pendência é só do Marketing.
  encaminhamento: { estado: 'feito' },
  marketing: { estado: 'pendente', resolvida: true, leadId: new Types.ObjectId(), criado: true, origem: { classificacao: 'anuncio_whatsapp', titulo: 'Promo', registravel: true }, evidencia: 'x', tentativas: 0, ...marketing },
})

beforeEach(() => {
  vi.clearAllMocks()
  mocks.updateOne.mockResolvedValue({ modifiedCount: 1 })
})

describe('settleOrigin', () => {
  it('ao concluir, a mensagem não guarda título, classificação nem evidência', async () => {
    mocks.findOne.mockReturnValue(message())
    mocks.associate.mockResolvedValue('anuncio_whatsapp')
    expect(await settleOrigin(ID, COMPANY)).toBe(true)
    expect(mocks.updateOne.mock.calls[0]![1]).toEqual({ $set: { 'marketing.estado': 'feito', 'marketing.origem': null, 'marketing.evidencia': null, 'marketing.referencia': null } })
    expect(mocks.redeem).not.toHaveBeenCalled()
    expect(mocks.observe).toHaveBeenCalledWith(null, expect.any(Date))
  })

  it.each([
    ['desconhecida', {}, 'sem_metadados'],
    ['restrita', {}, 'sem_autorizacao'],
    ['nao_confirmada', {}, 'nao_confirmada'],
    ['anunciante_nao_confirmado', {}, 'anunciante_nao_confirmado'],
    ['desconhecida', { origem: null }, 'coleta_desligada'],
  ])('origem %s %o conta o motivo %s uma vez', async (classe, marketing, motivo) => {
    mocks.findOne.mockReturnValue(message(marketing))
    mocks.associate.mockResolvedValue(classe)
    await settleOrigin(ID, COMPANY)
    expect(mocks.observe).toHaveBeenCalledTimes(1)
    expect(mocks.observe).toHaveBeenCalledWith(motivo, expect.any(Date))
  })

  it.each([
    ['desconhecida', true, null],
    ['desconhecida', false, 'sem_metadados'],
    ['anuncio_whatsapp', true, null],
  ])('referência do site depois da origem %s, vinculada: %s (ZC-97)', async (nativa, vinculada, motivo) => {
    const received = message({ referencia: { hash: 'h' } })
    mocks.findOne.mockReturnValue(received)
    mocks.associate.mockResolvedValue(nativa)
    mocks.redeem.mockResolvedValue(vinculada)
    expect(await settleOrigin(ID, COMPANY)).toBe(true)
    expect(mocks.redeem).toHaveBeenCalledWith(received, nativa, expect.any(Date))
    expect(mocks.observe).toHaveBeenCalledWith(motivo, expect.any(Date))
  })

  it('quem perde a corrida do encerramento não conta de novo; interação posterior também não conta', async () => {
    mocks.associate.mockResolvedValue('anuncio_whatsapp')
    mocks.findOne.mockReturnValue(message())
    mocks.updateOne.mockResolvedValueOnce({ modifiedCount: 0 })
    await settleOrigin(ID, COMPANY)
    mocks.findOne.mockReturnValue(message({ criado: false }))
    await settleOrigin(ID, COMPANY)
    expect(mocks.observe).not.toHaveBeenCalled()
  })
})

describe('recoverPendingOrigins', () => {
  it('retoma a pendência do Marketing sem olhar o encaminhamento, já concluído', async () => {
    mocks.find.mockReturnValue([message()])
    mocks.findOne.mockReturnValue(message())
    mocks.associate.mockResolvedValue('anuncio_whatsapp')
    expect(await recoverPendingOrigins()).toEqual({ concluidas: 1, pendentes: 0 })
    expect(Object.keys(mocks.find.mock.calls[0]![0] as object).some((key) => key.startsWith('encaminhamento'))).toBe(false)
    expect(mocks.observeRecovery).toHaveBeenCalledWith('success', expect.any(Date))
  })
})
