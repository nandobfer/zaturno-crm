import { Types } from 'mongoose'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { IMarketingConversionDelivery as Delivery } from '@/lib/db/models/MarketingConversionDelivery'
import type { DeliveryContext } from '@/features/marketing/conversions/services/delivery-request'
const mocks = vi.hoisted(() => ({
  receipt: vi.fn(),
  load: vi.fn(),
  begin: vi.fn(),
  free: vi.fn(),
  settle: vi.fn(),
  register: vi.fn(),
  end: vi.fn(),
  post: vi.fn(),
  held: vi.fn(),
  finish: vi.fn(),
  lock: vi.fn(),
  update: vi.fn(),
  mark: vi.fn(),
  verify: vi.fn(),
  save: vi.fn(),
  find: vi.fn(),
  read: vi.fn(),
  test: vi.fn(),
}))
vi.mock('@/lib/db/transaction', () => ({ inTransaction: (fn: () => unknown) => fn() }))
vi.mock('@/lib/crypto/secretBox', () => ({ decryptSecret: () => 'token' }))
vi.mock('@/features/marketing/conversions/services/availability', () => ({ marketingAvailability: vi.fn() }))
vi.mock('@/features/marketing/services/policy-service', () => ({ getRetentionPolicy: vi.fn() }))
vi.mock('@/features/marketing/conversions/services/meta-dispatch', () => ({ beginDispatch: mocks.begin, settleDispatch: mocks.free }))
vi.mock('@/features/marketing/conversions/services/meta-settlement', () => ({ settle: mocks.settle }))
vi.mock('@/features/marketing/conversions/services/meta-departure', () => ({
  registerDeparture: mocks.register,
  registerTestDeparture: mocks.test,
  endDeparture: mocks.end,
  DEPARTURE_START_MS: 3000,
}))
vi.mock('@/features/marketing/conversions/services/queue', () => ({ readHeld: (row: unknown, item: unknown) => item, updateHeld: mocks.held, finish: mocks.finish }))
vi.mock('@/features/marketing/conversions/services/delivery-request', () => ({ executionOf: vi.fn() }))
vi.mock('@/features/marketing/conversions/services/conversion-simulator', () => ({ recordAttempt: vi.fn() }))
vi.mock('@/features/marketing/conversions/destinations/meta-conversion-leads/delivery-case', () => ({ loadStage: mocks.load, capabilities: {} }))
vi.mock('@/features/marketing/conversions/destinations/meta-conversion-leads/telemetry', () => ({ mark: mocks.mark }))
vi.mock('@/features/marketing/conversions/destinations/meta-conversion-leads/graph-client', () => ({ postStage: mocks.post, verifyAsset: mocks.verify }))
vi.mock('@/lib/db/models/MarketingConsent', () => ({ MarketingConsent: { updateMany: mocks.lock } }))
vi.mock('@/lib/db/models/MarketingMetaConversionLeadsConnection', () => ({ MarketingMetaConversionLeadsConnection: { updateOne: mocks.update } }))
vi.mock('@/lib/db/models/MarketingSettings', () => ({ MarketingSettings: { updateOne: mocks.update } }))
vi.mock('@/lib/db/models/MarketingMetaReceipt', () => ({ MarketingMetaReceipt: { updateOne: mocks.receipt } }))
vi.mock('@/lib/db/models/MarketingConversionDelivery', () => ({ MarketingConversionDelivery: { findOne: () => ({ lean: mocks.read }) } }))
vi.mock('@/features/marketing/conversions/destinations/meta-conversion-leads/connection-service', () => ({
  findConnection: mocks.find,
  assertRevision: vi.fn(),
  save: mocks.save,
}))
vi.mock('@/features/marketing/google-ads/services/authority', () => ({ assertFullSendScope: vi.fn() }))
vi.mock('@/features/marketing/meta-lead-ads/services/access', () => ({ assertCanManageLeadAds: vi.fn() }))
vi.mock('@/lib/auth/company-route', () => ({ DomainError: class extends Error {} }))
import { processStage } from '@/features/marketing/conversions/destinations/meta-conversion-leads/delivery-service'
import { testConnection } from '@/features/marketing/conversions/destinations/meta-conversion-leads/verification-service'
const oid = () => new Types.ObjectId(),
  companyId = oid(),
  conversionId = oid(),
  leadgenId = '99887766554433221'
const now = new Date(),
  ocorridaEm = new Date(+now - 10000)
const row = { _id: oid(), companyId, conversionId, revisao: 2, modo: 'transmissao', conexaoId: oid(), marketing: { tentativas: 0 } } as Delivery
const connection = {
  _id: row.conexaoId,
  companyId,
  configuracao: 1,
  etapas: [{ nome: 'Lead' }],
  verificacao: { ok: true },
  modo: 'simulacao',
  datasetId: '55555',
  revisao: 2,
}
const item = {
  identity: { leadgenId, formId: '12345', receipt: { _id: oid() }, geradaEm: new Date(+now - 60000) },
  connection,
  conversion: { ocorridaEm },
  evaluation: { autorizacoes: [{ _id: oid() }, { _id: oid() }] },
  snapshot: { envelope: { destino: { acaoId: 'Converted' }, momento: { ocorridaEm } }, avaliacao: { prazo: { expirado: false }, elegivel: true, impedimentos: [] } },
}
const run = (delivery = row) => processStage(delivery, 'claim', { now } as DeliveryContext)
const blocked = (reason: string) => ({ ...item, snapshot: { ...item.snapshot, avaliacao: { prazo: { expirado: false }, elegivel: false, impedimentos: [reason] } } })
beforeEach(() => {
  vi.resetAllMocks()
  mocks.load.mockResolvedValue(item)
  mocks.begin.mockResolvedValue({ ok: true })
  mocks.post.mockResolvedValue({ tipo: 'aceito' })
  mocks.settle.mockResolvedValue({ situacao: 'aceito' })
  mocks.lock.mockResolvedValue({ matchedCount: 2 })
  mocks.update.mockResolvedValue({ matchedCount: 1 })
  mocks.find.mockResolvedValue(connection)
  mocks.read.mockResolvedValue(row)
  mocks.verify.mockResolvedValue({ ok: true, data: { data: [{ id: leadgenId }] } })
})
describe('Entrega compartilhada da Meta', () => {
  it('simula sem reservar ou transmitir', async () => {
    await run({ ...row, modo: 'simulacao' })
    expect(mocks.finish.mock.calls[0]![3].$set.situacao).toBe('simulado')
    expect(mocks.begin).not.toHaveBeenCalled()
    expect(mocks.post).not.toHaveBeenCalled()
  })
  it('reserva o fato, protege a chamada, confirma o recebimento e termina a saída', async () => {
    await run()
    expect(mocks.begin.mock.calls[0]![0]).toMatchObject({ companyId, conversionId, canal: 'meta_conversion_leads' })
    expect(mocks.register).toHaveBeenCalledBefore(mocks.post)
    expect(mocks.end).toHaveBeenCalledAfter(mocks.post)
    expect(mocks.post).toHaveBeenCalledExactlyOnceWith('55555', 'token', expect.stringContaining(leadgenId), ocorridaEm)
    expect(mocks.settle.mock.calls[0]![3]).toMatchObject({ situacao: 'aceito' })
    expect(mocks.mark).toHaveBeenCalledWith(companyId, conversionId, 'aceito')
  })
  it.each(['ja_transmitido', 'resultado_incerto', 'revisao_transmitida'])('respeita a reserva do WhatsApp: %s', async (impedimento) => {
    mocks.begin.mockResolvedValue({ ok: false, impedimento })
    await run()
    expect(mocks.post).not.toHaveBeenCalled()
    expect(mocks.finish.mock.calls[0]![3].$set.impedimentos).toEqual([impedimento])
  })
  it('espera o recebimento e retoma após a associação', async () => {
    mocks.load.mockResolvedValueOnce(blocked('estagio_anterior'))
    expect((await run()).passo).toBe('adiado')
    expect(mocks.begin).not.toHaveBeenCalled()
    await run()
    expect(mocks.post).toHaveBeenCalledOnce()
  })
  it.each(['plano_indisponivel', 'marketing_desligado', 'compartilhamento_ausente', 'atribuicao_ausente', 'autorizacao_expirada', 'vinculo_pausado'])(
    'revalida %s antes de sair',
    async (reason) => {
      mocks.load.mockResolvedValueOnce(item).mockResolvedValueOnce(blocked(reason))
      await run()
      expect(mocks.post).not.toHaveBeenCalled()
      expect(mocks.settle.mock.calls[0]![3]).toMatchObject({ situacao: 'bloqueado', impedimentos: [reason] })
    },
  )
  it('não redireciona pendência após edição', async () => {
    mocks.load.mockResolvedValueOnce(item).mockResolvedValueOnce({ ...item, connection: { ...connection, revisao: 3 }, snapshot: structuredClone(item.snapshot) })
    await run()
    expect(mocks.post).not.toHaveBeenCalled()
  })
  it('revogação no instante da saída libera a reserva sem envio', async () => {
    mocks.lock.mockResolvedValue({ matchedCount: 1 })
    await expect(run()).rejects.toThrow('Autorizações')
    expect(mocks.post).not.toHaveBeenCalled()
    expect(mocks.free.mock.calls[0]![2]).toBe('livre')
  })
  it('perda de resposta após a saída mantém o resultado incerto', async () => {
    mocks.post.mockRejectedValue(new Error())
    await run()
    expect(mocks.free).not.toHaveBeenCalled()
    expect(mocks.settle.mock.calls[0]![3].tipo).toBe('incerto')
  })
})
const test = () =>
  testConnection({ companyId: String(companyId) } as Parameters<typeof testConnection>[0], String(row.conexaoId), {
    codigoTeste: 'TEST123',
    revisao: 2,
    recebimentoId: String(item.identity.receipt._id),
  })
describe('Teste deliberado', () => {
  beforeEach(() => {
    const attempts = new Map<string, string>()
    mocks.receipt.mockImplementation(async (filter, update) => {
      if (update.$push) {
        const { chave, token } = update.$push.testesMeta
        if (filter['testesMeta.chave']?.$ne === chave && attempts.has(chave)) return { matchedCount: 0 }
        attempts.set(chave, token)
      }
      if (update.$pull) for (const [key, token] of attempts) if (token === filter['testesMeta.token']) attempts.delete(key)
      return { matchedCount: 1 }
    })
  })
  it('reserva o mesmo recebimento uma vez antes do POST de duas abas', async () => {
    const results = await Promise.allSettled([test(), test()])
    expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1)
    expect(mocks.receipt).toHaveBeenCalledBefore(mocks.post)
    expect(mocks.receipt.mock.calls[0]![0]).toMatchObject({ companyId, _id: item.identity.receipt._id, 'testesMeta.chave': { $ne: '["55555","Lead"]' } })
    await expect(test()).rejects.toThrow()
    expect(mocks.post).toHaveBeenCalledOnce()
  })
  it('mantém a reserva em caso de interrupção ou resultado incerto', async () => {
    mocks.post.mockRejectedValueOnce(new Error('timeout'))
    await test()
    expect(mocks.receipt.mock.lastCall![1]).toEqual({ $set: { 'testesMeta.$.estado': 'incerto' } })
    await expect(test()).rejects.toThrow()
    expect(mocks.post).toHaveBeenCalledOnce()
  })
  it('permite nova tentativa após recusa comprovada', async () => {
    mocks.post.mockResolvedValueOnce({ tipo: 'recusado' })
    await test()
    await test()
    expect(mocks.post).toHaveBeenCalledTimes(2)
  })
  it('exige que a Meta confirme o lead na lista do formulário', async () => {
    mocks.verify.mockResolvedValue({ ok: true, data: { data: [{ id: 'outro' }] } })
    await expect(test()).rejects.toThrow()
    expect(mocks.post).not.toHaveBeenCalled()
  })
  it('confere a submissão e não ativa nem reserva o envio comercial', async () => {
    await test()
    expect(mocks.test).toHaveBeenCalledBefore(mocks.post)
    expect(mocks.post.mock.calls[0]![2]).toContain('"test_event_code":"TEST123"')
    expect(mocks.begin).not.toHaveBeenCalled()
    expect(mocks.save.mock.calls[0]![3]).toEqual({ teste: { em: expect.any(Date), resultado: 'recebido' } })
  })
})
