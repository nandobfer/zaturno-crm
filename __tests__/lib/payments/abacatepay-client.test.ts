import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/integrations/debug', () => ({ integrationDebug: () => ({ response: vi.fn(), warn: vi.fn(), info: vi.fn() }) }))

import { mapAbacateError } from '@/lib/payments/abacatepay/client'
import { abacateModeFromKey, createAbacatePayGateway } from '@/lib/payments/abacatepay'
import { GatewayError } from '@/lib/payments/errors'

type Call = { url: string; init: RequestInit }

function fakeFetch(responses: Array<{ status: number; body: unknown }>) {
  const calls: Call[] = []
  const fetcher = vi.fn(async (url: string, init: RequestInit) => {
    calls.push({ url, init })
    const next = responses.shift()!
    return new Response(JSON.stringify(next.body), { status: next.status })
  })
  return { fetcher: fetcher as unknown as typeof fetch, calls }
}

describe('cliente HTTP do AbacatePay (ZC-23)', () => {
  it('mapeia os 401 da documentação, a permissão que falta (com a rota), 429 e 5xx', () => {
    expect(mapAbacateError(401, 'Invalid or inactive API key', '/stores/get').code).toBe('invalid_key')
    expect(mapAbacateError(401, 'API key has expired', '/stores/get').code).toBe('expired_key')
    expect(mapAbacateError(401, 'API key version mismatch', '/stores/get').describe()).toBe('A chave é da API v1; crie uma chave da API v2.')
    const missing = mapAbacateError(401, 'Insufficient permissions', '/webhooks/create')
    expect(missing.describe()).toBe('A chave não tem a permissão WEBHOOK:CREATE (rota /webhooks/create).')
    expect(mapAbacateError(429, 'Too many', '/products/list').code).toBe('rate_limited')
    expect(mapAbacateError(503, null, '/products/list').code).toBe('unavailable')
    expect(mapAbacateError(400, 'Bad', '/products/create').code).toBe('rejected')
  })

  it('Bearer com a chave, URL base v2 e um único item no checkout de assinatura (preço × quantidade)', async () => {
    const { fetcher, calls } = fakeFetch([{ status: 200, body: { data: { id: 'bill_1', url: 'https://pay.test/bill_1', status: 'PENDING' }, success: true, error: null } }])
    const gateway = createAbacatePayGateway('abc_dev_xyz', 'teste', fetcher)
    const ref = await gateway.createSubscriptionCheckout({ productId: 'prod_1', quantidade: 4, customerId: 'cust_1', externalId: 'zaturno-x', metadata: { tipo: 'vagas' }, completionUrl: 'https://crm.test/r', returnUrl: 'https://crm.test/r' })
    expect(ref).toEqual({ checkoutId: 'bill_1', url: 'https://pay.test/bill_1', status: 'pendente' })
    expect(calls[0]!.url).toBe('https://api.abacatepay.com/v2/subscriptions/create')
    expect((calls[0]!.init.headers as Record<string, string>).Authorization).toBe('Bearer abc_dev_xyz')
    const sent = JSON.parse(String(calls[0]!.init.body))
    expect(sent.items).toEqual([{ id: 'prod_1', quantity: 4 }])
    expect(sent.methods).toEqual(['CARD'])
  })

  it('ensureProduct é idempotente: externalId repetido → busca o produto já criado e o reaproveita', async () => {
    const { fetcher, calls } = fakeFetch([
      { status: 400, body: { data: null, success: false, error: 'Product with externalId already exists' } },
      { status: 200, body: { data: { id: 'prod_9', externalId: 'zaturno-terra-mensal-v2', name: 'Terra', price: 5000, cycle: 'MONTHLY', status: 'ACTIVE' }, success: true, error: null } },
    ])
    const gateway = createAbacatePayGateway('abc_dev_xyz', 'teste', fetcher)
    const product = await gateway.ensureProduct({ externalId: 'zaturno-terra-mensal-v2', nome: 'Terra', descricao: 'x', precoCentavos: 5000, ciclo: 'mensal' })
    expect(product).toMatchObject({ productId: 'prod_9', precoCentavos: 5000, ciclo: 'mensal' })
    expect(calls[1]!.url).toBe('https://api.abacatepay.com/v2/products/get?externalId=zaturno-terra-mensal-v2')
  })

  it('cancelar assinatura já cancelada conta como sucesso; outras recusas propagam', async () => {
    const already = fakeFetch([{ status: 400, body: { data: null, success: false, error: "Subscription doesn't exists or not active." } }])
    await expect(createAbacatePayGateway('k', 'teste', already.fetcher).cancelSubscription('subs_1')).resolves.toBeUndefined()
    const down = fakeFetch([{ status: 500, body: { data: null, success: false, error: 'boom' } }])
    await expect(createAbacatePayGateway('k', 'teste', down.fetcher).cancelSubscription('subs_1')).rejects.toBeInstanceOf(GatewayError)
  })

  it('modo pela chave: abc_dev_ = Modo Teste, abc_prod_ = produção, outra = desconhecido', () => {
    expect(abacateModeFromKey('abc_dev_123')).toBe('teste')
    expect(abacateModeFromKey('abc_prod_123')).toBe('producao')
    expect(abacateModeFromKey('sk_x')).toBeNull()
  })
})
