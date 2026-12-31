import { createHmac } from 'crypto'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({ store: vi.fn(), kick: vi.fn(), log: vi.fn(), config: vi.fn() }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: mocks.log, warn: mocks.log, error: mocks.log }), logger: { info: mocks.log, warn: mocks.log, error: mocks.log } }))
vi.mock('@/lib/integrations/config', () => ({ getIntegrationConfig: mocks.config }))
vi.mock('@/features/marketing/meta-lead-ads/services/intake-service', () => ({ storeSubmission: mocks.store }))
vi.mock('@/features/marketing/meta-lead-ads/services/processing', () => ({ kickLeadAdsQueue: mocks.kick }))

import { GET, POST } from '@/app/api/webhooks/meta-lead-ads/route'

const URL_ = 'http://x/api/webhooks/meta-lead-ads'
const sign = (body: string, secret = 'app-secret') => `sha256=${createHmac('sha256', secret).update(body).digest('hex')}`
const event = (id = '90071992547409931') => `{"object":"page","entry":[{"id":"1","changes":[{"field":"leadgen","value":{"leadgen_id":${id},"page_id":1,"form_id":2,"created_time":1767225600}},{"field":"feed","value":{}}]}]}`
const post = (body: string, signature: string | null = sign(body)) => POST(new NextRequest(URL_, { method: 'POST', body, headers: signature ? { 'x-hub-signature-256': signature } : {} }))
const verify = (token: string) => GET(new NextRequest(`${URL_}?hub.mode=subscribe&hub.verify_token=${token}&hub.challenge=123`))

beforeEach(() => {
  vi.clearAllMocks()
  mocks.config.mockResolvedValue({ zaturnoAppId: '1', zaturnoAppSecret: 'app-secret', leadAdsConfigId: '2', leadAdsVerifyToken: 'verifica', webhookVerifyToken: 'whatsapp' })
  mocks.store.mockResolvedValue(1)
})

describe('webhook dos formulários da Meta', () => {
  it('handshake usa o token próprio, não o do WhatsApp', async () => {
    const accepted = await verify('verifica')
    expect([accepted.status, await accepted.text()]).toEqual([200, '123'])
    expect((await verify('whatsapp')).status).toBe(403)
    mocks.config.mockResolvedValue({})
    expect((await verify('')).status).toBe(403)
  })

  it('sem assinatura válida nada é guardado', async () => {
    for (const signature of [null, 'sha256=zz', sign(event(), 'outro')]) expect((await post(event(), signature)).status).toBe(401)
    expect(mocks.store).not.toHaveBeenCalled()
  })

  it('guarda o id exato antes de responder 200 e só então chama a fila', async () => {
    const response = await post(event())
    expect([response.status, await response.json()]).toEqual([200, { received: true, outcome: 'recebido' }])
    expect(mocks.store).toHaveBeenCalledExactlyOnceWith({ leadgen_id: '90071992547409931', page_id: '1', form_id: '2', created_time: 1767225600 })
    expect(mocks.kick).toHaveBeenCalledOnce()
  })

  it('página ou formulário de ninguém recebe a mesma resposta', async () => {
    mocks.store.mockResolvedValue(0)
    const response = await post(event())
    expect([response.status, await response.json()]).toEqual([200, { received: true, outcome: 'recebido' }])
    expect(mocks.kick).not.toHaveBeenCalled()
  })

  it('falha ao guardar pede nova entrega, sem dado do evento no log', async () => {
    mocks.store.mockRejectedValue(new Error('dup key 90071992547409931'))
    expect((await post(event())).status).toBe(503)
    expect(JSON.stringify(mocks.log.mock.calls)).not.toContain('90071992547409931')
  })

  it('corpo acima do limite e JSON inválido são recusados', async () => {
    expect((await post('x'.repeat(1024 * 1024 + 1))).status).toBe(413)
    expect((await post('{')).status).toBe(400)
  })
})
