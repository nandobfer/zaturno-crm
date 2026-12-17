import { createHmac } from 'crypto'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({
  config: vi.fn(),
  numbers: [] as Array<Record<string, unknown>>,
  processInboundEvent: vi.fn(),
  applyStatusEvent: vi.fn(),
  applyTemplateWebhookUpdates: vi.fn(),
  applyAccountEvents: vi.fn(),
  stateUpdate: vi.fn(),
}))

vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }), logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/integrations/debug', () => ({ integrationDebug: () => ({ error: vi.fn(), warn: vi.fn(), info: vi.fn(), success: vi.fn(), request: vi.fn(), response: vi.fn() }) }))
vi.mock('@/lib/integrations/config', () => ({ getIntegrationConfig: mocks.config }))
vi.mock('@/lib/crypto/secretBox', () => ({ decryptSecret: (box: { plain: string }) => box.plain }))
vi.mock('@/lib/db/models/WhatsAppNumber', () => ({ WhatsAppNumber: { find: () => ({ select: () => ({ lean: async () => mocks.numbers }) }) } }))
vi.mock('@/lib/db/models/MetaWebhookState', () => ({ MetaWebhookState: { updateOne: mocks.stateUpdate } }))
vi.mock('@/features/whatsapp/inbound/inbound-service', () => ({ processInboundEvent: mocks.processInboundEvent }))
vi.mock('@/features/whatsapp/status/message-status-service', () => ({ applyStatusEvent: mocks.applyStatusEvent }))
vi.mock('@/features/whatsapp/templates/template-service', () => ({ applyTemplateWebhookUpdates: mocks.applyTemplateWebhookUpdates }))
vi.mock('@/features/whatsapp/meta/account-events', () => ({ applyAccountEvents: mocks.applyAccountEvents }))

import { GET, POST } from '@/app/api/webhooks/meta/route'
import { invalidateAppSecretIndex } from '@/features/whatsapp/meta/app-secret-index'
import { resetInvalidSignatureThrottle } from '@/features/whatsapp/meta/webhook-processor'

const sign = (body: string, secret: string) => `sha256=${createHmac('sha256', secret).update(body).digest('hex')}`
const messageBody = (phoneNumberId: string, wabaId = 'W1') =>
  JSON.stringify({
    object: 'whatsapp_business_account',
    entry: [
      {
        id: wabaId,
        changes: [
          {
            field: 'messages',
            value: {
              messaging_product: 'whatsapp',
              metadata: { display_phone_number: '554140000000', phone_number_id: phoneNumberId },
              contacts: [{ profile: { name: 'Ana' }, wa_id: '5541999999999' }],
              messages: [{ from: '5541999999999', id: 'wamid.IN1', timestamp: '1749416383', type: 'text', text: { body: 'Olá' } }],
              statuses: [{ id: 'wamid.OUT1', status: 'delivered', timestamp: '1749416390', recipient_id: '5541999999999' }],
            },
          },
        ],
      },
    ],
  })
const post = (body: string, signature?: string) =>
  POST(new NextRequest('http://x/api/webhooks/meta', { method: 'POST', body, headers: signature ? { 'x-hub-signature-256': signature } : {} }))
const verify = (query: string) => GET(new NextRequest(`http://x/api/webhooks/meta?${query}`))

beforeEach(() => {
  vi.clearAllMocks()
  invalidateAppSecretIndex()
  resetInvalidSignatureThrottle()
  mocks.config.mockResolvedValue({ webhookVerifyToken: 'verifica-123', zaturnoAppSecret: 'zaturno-secret' })
  mocks.numbers = [{ companyId: 'c1', phoneNumberId: 'P1', wabaId: 'W1', appSecret: { plain: 'app-secret-p1' } }]
  mocks.processInboundEvent.mockResolvedValue({ outcome: 'processada', companies: 1 })
  mocks.applyStatusEvent.mockResolvedValue('updated')
})

describe('GET /api/webhooks/meta (handshake)', () => {
  it('token de verificação correto → 200 com o hub.challenge em texto puro', async () => {
    const res = await verify('hub.mode=subscribe&hub.verify_token=verifica-123&hub.challenge=987654')
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toContain('text/plain')
    expect(await res.text()).toBe('987654')
  })

  it('token errado, parâmetros faltando ou token não definido → 403', async () => {
    expect((await verify('hub.mode=subscribe&hub.verify_token=errado&hub.challenge=1')).status).toBe(403)
    expect((await verify('hub.mode=subscribe&hub.challenge=1')).status).toBe(403)
    mocks.config.mockResolvedValue({})
    expect((await verify('hub.mode=subscribe&hub.verify_token=&hub.challenge=1')).status).toBe(403)
    mocks.config.mockRejectedValue(new Error('sem config'))
    expect((await verify('hub.mode=subscribe&hub.verify_token=verifica-123&hub.challenge=1')).status).toBe(403)
  })
})

describe('POST /api/webhooks/meta', () => {
  it('sem assinatura ou com assinatura inválida → 401 e nada é processado', async () => {
    const body = messageBody('P1')
    const missing = await post(body)
    expect(missing.status).toBe(401)
    expect(await missing.json()).toEqual({ received: false, outcome: 'assinatura_invalida' })
    expect((await post(body, 'sha256=abc')).status).toBe(401)
    expect((await post(body, sign(body, 'outro-segredo'))).status).toBe(401)
    // número conhecido não aceita o segredo global do Zaturno
    expect((await post(body, sign(body, 'zaturno-secret'))).status).toBe(401)
    expect(mocks.processInboundEvent).not.toHaveBeenCalled()
    expect(mocks.applyStatusEvent).not.toHaveBeenCalled()
  })

  it('recusa por assinatura não apaga a situação do último evento: só data e contador à parte, no máximo uma gravação por minuto', async () => {
    const body = messageBody('P1')
    await post(body)
    await post(body, 'sha256=abc')
    await post(body, sign(body, 'outro-segredo'))
    expect(mocks.stateUpdate).toHaveBeenCalledTimes(1)
    const [, update] = mocks.stateUpdate.mock.calls[0]!
    expect(update).toEqual({ $set: { lastInvalidSignatureAt: expect.any(Date) }, $inc: { invalidSignatureCount: 1 } })
    for (const [, call] of mocks.stateUpdate.mock.calls) expect(JSON.stringify(call)).not.toMatch(/lastOutcome|lastEventAt/)
  })

  it('as recusas acumuladas na janela são gravadas juntas no fim dela (contagem total e data da última)', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
    try {
      const body = messageBody('P1')
      vi.setSystemTime(new Date('2026-11-21T10:00:00Z'))
      await post(body)
      await vi.advanceTimersByTimeAsync(10_000)
      await post(body)
      await vi.advanceTimersByTimeAsync(10_000)
      await post(body, 'sha256=abc')
      expect(mocks.stateUpdate).toHaveBeenCalledTimes(1)
      expect(mocks.stateUpdate.mock.calls[0]![1]).toEqual({ $set: { lastInvalidSignatureAt: new Date('2026-11-21T10:00:00Z') }, $inc: { invalidSignatureCount: 1 } })
      // Fim da janela de 1 minuto: grava o acumulado (2) com a data da última recusa.
      await vi.advanceTimersByTimeAsync(39_000)
      expect(mocks.stateUpdate).toHaveBeenCalledTimes(1)
      await vi.advanceTimersByTimeAsync(1_000)
      expect(mocks.stateUpdate).toHaveBeenCalledTimes(2)
      expect(mocks.stateUpdate.mock.calls[1]![1]).toEqual({ $set: { lastInvalidSignatureAt: new Date('2026-11-21T10:00:20Z') }, $inc: { invalidSignatureCount: 2 } })
      // Sem recusas pendentes, o fim da janela seguinte não grava nada.
      await vi.advanceTimersByTimeAsync(120_000)
      expect(mocks.stateUpdate).toHaveBeenCalledTimes(2)
    } finally {
      vi.useRealTimers()
    }
  })

  it('assinatura válida: responde 200 na hora e processa mensagens e status depois da resposta', async () => {
    const body = messageBody('P1')
    const res = await post(body, sign(body, 'app-secret-p1'))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ received: true, outcome: 'recebido' })
    // Processa depois da resposta (runAfterResponse): a situação do último evento fecha o processamento.
    await vi.waitFor(() => expect(mocks.stateUpdate).toHaveBeenCalledWith(expect.anything(), { $set: expect.objectContaining({ lastOutcome: 'processado' }) }, expect.anything()))
    // ZC-90: a chegada na rota (antes da resposta 200) segue junto, para virar o recebimento da mensagem.
    expect(mocks.processInboundEvent).toHaveBeenCalledWith(expect.objectContaining({ phoneNumberId: 'P1', wabaId: 'W1', profileName: 'Ana', message: expect.objectContaining({ id: 'wamid.IN1' }) }), expect.any(Date))
    expect(mocks.applyStatusEvent).toHaveBeenCalledWith(expect.objectContaining({ id: 'wamid.OUT1', status: 'delivered', phoneNumberId: 'P1' }))
    expect(mocks.stateUpdate).toHaveBeenCalledWith({ _id: 'global' }, { $set: expect.objectContaining({ lastOutcome: 'processado' }) }, { upsert: true })
  })

  it('número não cadastrado (assinado pelo app do Zaturno) → 200 e mensagem descartada', async () => {
    mocks.processInboundEvent.mockResolvedValue({ outcome: 'descartada', companies: 0 })
    mocks.applyStatusEvent.mockResolvedValue('not_found')
    const body = messageBody('P9', 'W9')
    const res = await post(body, sign(body, 'zaturno-secret'))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ received: true, outcome: 'recebido' })
    // Processa depois da resposta (runAfterResponse): a situação do último evento fecha o processamento.
    await vi.waitFor(() => expect(mocks.stateUpdate).toHaveBeenCalledWith(expect.anything(), { $set: expect.objectContaining({ lastOutcome: 'descartado' }) }, expect.anything()))
  })

  it('falha ao processar um item não derruba o webhook: 200 com outcome erro', async () => {
    mocks.processInboundEvent.mockRejectedValue(new Error('boom'))
    const body = messageBody('P1')
    const res = await post(body, sign(body, 'app-secret-p1'))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ received: true, outcome: 'recebido' })
    // Processa depois da resposta (runAfterResponse): a situação do último evento fecha o processamento.
    await vi.waitFor(() => expect(mocks.stateUpdate).toHaveBeenCalledWith(expect.anything(), { $set: expect.objectContaining({ lastOutcome: 'erro' }) }, expect.anything()))
    expect(mocks.applyStatusEvent).toHaveBeenCalled()
  })

  it('corpo assinado que não é JSON → 200 descartado', async () => {
    const body = 'nao-json'
    const res = await post(body, sign(body, 'zaturno-secret'))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ received: true, outcome: 'recebido' })
    // Processa depois da resposta (runAfterResponse): a situação do último evento fecha o processamento.
    await vi.waitFor(() => expect(mocks.stateUpdate).toHaveBeenCalledWith(expect.anything(), { $set: expect.objectContaining({ lastOutcome: 'descartado' }) }, expect.anything()))
  })
})
