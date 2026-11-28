import { createHmac } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { billingCollection, type BillingCollection } from '../../helpers/billing-models'
import { memoryCollection } from '../../helpers/mongo-memory'

const SECRET = 's'.repeat(64)
const mocks = vi.hoisted(() => ({
  events: null as unknown as BillingCollection,
  state: null as unknown as ReturnType<typeof import('../../helpers/mongo-memory').memoryCollection>,
  process: vi.fn(),
  publish: vi.fn(async () => undefined),
  audit: vi.fn(),
}))

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.audit }))
vi.mock('@/lib/pusher/channels', () => ({ publishToChannels: mocks.publish }))
vi.mock('@/lib/db/models/BillingEvent', () => ({ get BillingEvent() { return mocks.events } }))
vi.mock('@/lib/db/models/BillingGatewayState', () => ({ get BillingGatewayState() { return mocks.state }, gatewayStateId: (g: string, m: string) => `${g}:${m}` }))
vi.mock('@/features/billing/services/event-processor', () => ({ processBillingEvent: mocks.process }))
vi.mock('@/lib/db/models/Company', () => ({ Company: { find: () => ({ select: () => ({ lean: async () => [] }) }) } }))
// ZC-71: a entrada do webhook é do módulo `@nandobfer/integracoes/pagamentos`, com os registros e o efeito do CRM.
vi.mock('@/lib/integrations/runtime', () => ({}))

import { pagamentosServer, reprocessBillingEvent, resetRejectionBufferForTests } from '@nandobfer/integracoes/pagamentos/server'
import { POST } from '@/app/api/webhooks/payments/abacatepay/route'
import { PAGAMENTOS_MODULE_OPTIONS } from '@/features/billing/services/payments-module'
import { startModuleRuntime } from '../../helpers/module-runtime'

/** Chave pública do AbacatePay que assina o corpo das entregas (documentação do provedor). */
const ABACATEPAY_WEBHOOK_PUBLIC_KEY =
  't9dXRhHHo3yDEj5pVDYz0frf7q6bMKyMRmxxCPIPp3RCplBfXRxqlC6ZpiWmOqj4L63qEaeUOtrCI8P0VMUgo6iIga2ri9ogaHFs0WIIywSMg0q7RmBfybe1E5XJcfC4IW3alNqym0tXoAKkzvfEjZxV6bE0oG2zJrNNYmUCKZyV0KZ3JS8Votf9EAWWYdiDkMkpbMdPggfh1EqHlVkMiTady6jOR3hyzGEHrIz2Ret0xHKMbiqkr9HS1JhNHDX9'

const payload = (id = 'log_1') =>
  JSON.stringify({
    id,
    event: 'subscription.completed',
    apiVersion: 2,
    devMode: true,
    data: { subscription: { id: 'subs_1', status: 'ACTIVE', frequency: 'MONTHLY', amount: 5000, createdAt: '2026-11-05T15:00:00.000Z', updatedAt: '2026-11-05T15:00:00.000Z' }, checkout: { id: 'bill_1' } },
  })

function request(body: string, opts: { secret?: string; signature?: string } = {}) {
  const signature = opts.signature ?? createHmac('sha256', ABACATEPAY_WEBHOOK_PUBLIC_KEY).update(body).digest('base64')
  return new NextRequest('https://crm.test/api/webhooks/payments/abacatepay', {
    method: 'POST',
    body,
    headers: { 'content-type': 'application/json', 'x-webhook-secret': opts.secret ?? SECRET, 'x-webhook-signature': signature },
  })
}

beforeEach(async () => {
  vi.clearAllMocks()
  await startModuleRuntime({
    adapters: [pagamentosServer(PAGAMENTOS_MODULE_OPTIONS)],
    values: { pagamentos: () => ({ gateway: 'abacatepay', modo: 'teste', apiKeyTeste: 'abc_dev_x', webhookSecretTeste: SECRET }) },
    audit: mocks.audit,
    trigger: mocks.publish,
  })
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-11-23T12:00:00Z'))
  resetRejectionBufferForTests()
  mocks.events = billingCollection([['gateway', 'eventId']])
  mocks.state = memoryCollection()
  mocks.process.mockResolvedValue({ resultado: 'processado', motivo: null, companyId: '65a000000000000000000001' })
})
afterEach(() => vi.useRealTimers())

describe('webhook do AbacatePay (ZC-23, §8.1)', () => {
  it('entrega válida: processa dentro da requisição, registra "processado" e responde 200', async () => {
    const res = await POST(request(payload()))
    expect(res.status).toBe(200)
    expect(mocks.process).toHaveBeenCalledTimes(1)
    expect(mocks.events.docs[0]).toMatchObject({ eventId: 'log_1', resultado: 'processado', companyId: '65a000000000000000000001' })
    expect(mocks.publish).toHaveBeenCalledWith(['private-integration-pagamentos'], 'billing-event-recorded', { eventId: 'log_1', resultado: 'processado' })
  })

  it('segredo ou assinatura inválidos: 401 sem efeito nenhum; as recusas são contadas no máximo 1 vez por minuto', async () => {
    expect((await POST(request(payload(), { secret: 'x'.repeat(64) }))).status).toBe(401)
    expect((await POST(request(payload(), { signature: 'abc' }))).status).toBe(401)
    expect(mocks.process).not.toHaveBeenCalled()
    expect(mocks.events.docs).toHaveLength(0)
    // A primeira recusa grava; a segunda, na mesma janela, só acumula.
    expect(mocks.state.docs).toEqual([expect.objectContaining({ recusas: expect.objectContaining({ total: 1 }) })])
    vi.setSystemTime(new Date('2026-11-23T12:01:01Z'))
    await POST(request(payload(), { secret: 'y'.repeat(64) }))
    expect(mocks.state.docs[0]).toMatchObject({ recusas: { total: 3 } })
  })

  it('idempotência: a retentativa do mesmo evento já processado responde 200 sem processar de novo', async () => {
    await POST(request(payload()))
    const res = await POST(request(payload()))
    expect(res.status).toBe(200)
    expect(mocks.process).toHaveBeenCalledTimes(1)
  })

  it('falha no processamento: registra "falha" com o motivo, audita e responde 500 (o gateway tenta de novo); a retentativa reprocessa', async () => {
    mocks.process.mockRejectedValueOnce(new Error('banco fora'))
    const res = await POST(request(payload()))
    expect(res.status).toBe(500)
    expect(mocks.events.docs[0]).toMatchObject({ resultado: 'falha', motivo: 'banco fora' })
    expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'Assinatura', depois: expect.objectContaining({ falha: 'banco fora' }) }))
    expect((await POST(request(payload()))).status).toBe(200)
    expect(mocks.events.docs[0]).toMatchObject({ resultado: 'processado', tentativas: 2 })
  })

  it('entrega repetida enquanto a primeira ainda processa: 503 sem executar em paralelo; depois do prazo, retoma', async () => {
    let release!: () => void
    mocks.process.mockImplementationOnce(() => new Promise((resolve) => (release = () => resolve({ resultado: 'processado', motivo: null, companyId: null }))))
    const first = POST(request(payload()))
    await vi.waitFor(() => expect(mocks.process).toHaveBeenCalledTimes(1))
    expect(mocks.events.docs[0]).toMatchObject({ resultado: 'processando' })
    expect((await POST(request(payload()))).status).toBe(503)
    expect(mocks.process).toHaveBeenCalledTimes(1)
    release()
    expect((await first).status).toBe(200)
    expect(mocks.events.docs[0]).toMatchObject({ resultado: 'processado', processandoDesde: null })
    // Processamento abandonado (a função caiu sem responder): passado o prazo, a próxima entrega retoma.
    mocks.events.docs[0]!.resultado = 'processando'
    mocks.events.docs[0]!.processandoDesde = new Date('2026-11-23T11:55:00Z')
    expect((await POST(request(payload()))).status).toBe(200)
    expect(mocks.process).toHaveBeenCalledTimes(2)
  })

  it('"Reprocessar" não roda evento em curso (409) e só aceita falha real', async () => {
    mocks.process.mockRejectedValueOnce(new Error('banco fora'))
    await POST(request(payload()))
    const id = mocks.events.docs[0]!._id as string
    mocks.events.docs[0]!.resultado = 'processando'
    mocks.events.docs[0]!.processandoDesde = new Date()
    await expect(reprocessBillingEvent(id, 'u')).rejects.toMatchObject({ status: 409 })
    mocks.events.docs[0]!.resultado = 'falha'
    expect(await reprocessBillingEvent(id, 'u')).toEqual({ resultado: 'processado', motivo: null })
  })

  it('evento ignorado (empresa inexistente, outro modo…) responde 2xx; JSON inválido responde 400', async () => {
    mocks.process.mockResolvedValueOnce({ resultado: 'ignorado', motivo: 'Empresa inexistente ou removida', companyId: null })
    expect((await POST(request(payload()))).status).toBe(200)
    expect(mocks.events.docs[0]).toMatchObject({ resultado: 'ignorado', motivo: 'Empresa inexistente ou removida' })
    expect((await POST(request('{nao json'))).status).toBe(400)
  })
})
