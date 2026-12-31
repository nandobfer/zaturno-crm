import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Types } from 'mongoose'

const mocks = vi.hoisted(() => ({ docs: [] as Record<string, unknown>[], create: vi.fn(), updateOne: vi.fn(), deleteMany: vi.fn() }))
vi.mock('@/lib/db/models/MarketingMetaDispatch', () => ({
  MarketingMetaDispatch: { find: () => ({ lean: async () => mocks.docs }), create: mocks.create, updateOne: mocks.updateOne, deleteMany: mocks.deleteMany },
}))

import { beginDispatch, dispatchConflict, mergeDispatches, resolveUncertain, settleDispatch } from '@/features/marketing/conversions/services/meta-dispatch'
import { NOT_IN_COURSE } from '@/features/marketing/conversions/services/meta-departure'
import { settlementOf } from '@/features/marketing/conversions/destinations/meta-whatsapp/delivery-service'

/** Envio lógico único entre as rotas Meta (ZC-100). A disputa real entre gravações está no teste com MongoDB. */

const companyId = new Types.ObjectId()
const [sale, other] = [new Types.ObjectId(), new Types.ObjectId()]
const now = new Date('2026-12-31T12:00:00Z')
const request = (canal = 'meta_whatsapp') => ({ companyId, conversionId: sale, revisao: 1, deliveryId: new Types.ObjectId(), canal, token: 't1', now })
const dispatch = (situacao: string, extra = {}) => ({ _id: new Types.ObjectId(), companyId, conversionIds: [sale], situacao, revisao: 1, token: 't0', ...extra })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.docs = []
  mocks.updateOne.mockResolvedValue({ matchedCount: 1 })
})

describe('reserva do envio', () => {
  it('sem envio anterior, reserva', async () => {
    expect(await beginDispatch(request())).toEqual({ ok: true })
    expect(mocks.create.mock.calls[0]![0][0]).toMatchObject({ companyId, conversionIds: [sale], situacao: 'transmitindo', token: 't1' })
  })

  it('aceito ou incerto impede outra rota Meta, outro vínculo e outra revisão', async () => {
    mocks.docs = [dispatch('aceita')]
    expect(await beginDispatch(request('meta_site'))).toEqual({ ok: false, impedimento: 'ja_transmitido' })
    expect(dispatchConflict(dispatch('aceita') as never, 2)).toEqual({ ok: false, impedimento: 'revisao_transmitida' })
    mocks.docs = [dispatch('incerta')]
    expect(await beginDispatch(request())).toEqual({ ok: false, impedimento: 'resultado_incerto' })
    expect(mocks.create).not.toHaveBeenCalled()
    expect(mocks.updateOne).not.toHaveBeenCalled()
  })

  it('em andamento espera; livre é retomado, e quem perde a disputa espera', async () => {
    mocks.docs = [dispatch('transmitindo')]
    expect(await beginDispatch(request())).toEqual({ ok: false, aguardar: true })
    mocks.docs = [dispatch('livre')]
    expect(await beginDispatch(request())).toEqual({ ok: true })
    expect(mocks.updateOne.mock.calls[0]![0]).toMatchObject({ situacao: 'livre', token: 't0' })
    mocks.updateOne.mockResolvedValue({ matchedCount: 0 })
    expect(await beginDispatch(request())).toEqual({ ok: false, aguardar: true })
  })

  it('só o dono do token conclui, e só o incerto é conferido', async () => {
    await settleDispatch(companyId, 't1', 'aceita', now)
    expect(mocks.updateOne.mock.calls[0]![0]).toEqual({ companyId, token: 't1', situacao: { $in: ['transmitindo', 'incerta'] } })
    await resolveUncertain(companyId, sale, 't1', false, now)
    expect(mocks.updateOne.mock.calls[1]![0]).toEqual({ companyId, deliveryId: sale, token: 't1', situacao: 'incerta' })
    expect(mocks.updateOne.mock.calls[1]![1].$set.situacao).toBe('livre')
  })

  it('interrupção não alcança uma chamada em curso', async () => {
    await settleDispatch(companyId, 't1', 'incerta', now, undefined, NOT_IN_COURSE)
    expect(mocks.updateOne.mock.calls[0]![0]).toMatchObject({ token: 't1', $expr: { $lte: ['$saidaAte', '$$NOW'] } })
  })

  it('mescla: o envio aceito prevalece e passa a cobrir as duas ocorrências', async () => {
    const [free, accepted] = [dispatch('livre'), dispatch('aceita', { conversionIds: [other] })]
    mocks.docs = [free, accepted]
    await mergeDispatches(companyId, other, sale)
    expect(mocks.deleteMany.mock.calls[0]![0]._id.$in).toEqual([free._id])
    const [where, change] = mocks.updateOne.mock.calls[0]!
    expect(where._id).toBe(accepted._id)
    expect(change.$set.conversionIds.map(String).sort()).toEqual([sale, other].map(String).sort())
  })
})

describe('efeito do resultado', () => {
  it('só a falha comprovadamente anterior ao aceite libera o envio', () => {
    expect(settlementOf({ tipo: 'concluido', modo: 'transmissao', situacao: 'aceito', impedimentos: [] })).toMatchObject({ situacao: 'aceito', dispatch: 'aceita' })
    expect(settlementOf({ tipo: 'incerto', motivo: 'sem_confirmacao' })).toMatchObject({ situacao: 'incerto', dispatch: 'incerta', impedimentos: ['resultado_incerto'] })
    expect(settlementOf({ tipo: 'falha', definitiva: true, motivo: 'recusado' })).toMatchObject({ situacao: 'falha', motivo: 'recusado', dispatch: 'livre' })
    expect(settlementOf({ tipo: 'falha', definitiva: true, motivo: 'substituida' })).toMatchObject({ situacao: 'substituido', motivo: null, dispatch: 'livre' })
    expect(settlementOf({ tipo: 'concluido', modo: 'transmissao', situacao: 'bloqueado', impedimentos: ['autorizacao_encerrada'] })).toMatchObject({ situacao: 'bloqueado', dispatch: 'livre' })
  })
})
