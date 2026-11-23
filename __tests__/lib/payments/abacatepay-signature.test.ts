import { createHmac } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { ABACATEPAY_WEBHOOK_PUBLIC_KEY, verifyAbacateDelivery } from '@/lib/payments/abacatepay/signature'

const SECRET = 'a'.repeat(64)
const PREVIOUS = 'b'.repeat(64)
const body = Buffer.from('{"id":"log_1","event":"subscription.completed","data":{"valor":1}}')
const sign = (raw: Buffer) => createHmac('sha256', ABACATEPAY_WEBHOOK_PUBLIC_KEY).update(raw).digest('base64')
const headers = (values: Record<string, string>) => new Headers(values)
const URL_BASE = 'https://crm.test/api/webhooks/payments/abacatepay'

describe('verificação da entrega do webhook do AbacatePay (ZC-23)', () => {
  it('segredo certo + HMAC certo do corpo bruto → aceita', () => {
    expect(verifyAbacateDelivery({ rawBody: body, headers: headers({ 'x-webhook-secret': SECRET, 'x-webhook-signature': sign(body) }), url: URL_BASE, secrets: [SECRET] })).toBe(true)
  })

  it('o segredo também vale pela query (?webhookSecret=)', () => {
    expect(verifyAbacateDelivery({ rawBody: body, headers: headers({ 'x-webhook-signature': sign(body) }), url: `${URL_BASE}?webhookSecret=${SECRET}`, secrets: [SECRET] })).toBe(true)
  })

  it('segredo errado, sem segredo ou sem assinatura → recusa', () => {
    expect(verifyAbacateDelivery({ rawBody: body, headers: headers({ 'x-webhook-secret': 'x'.repeat(64), 'x-webhook-signature': sign(body) }), url: URL_BASE, secrets: [SECRET] })).toBe(false)
    expect(verifyAbacateDelivery({ rawBody: body, headers: headers({ 'x-webhook-signature': sign(body) }), url: URL_BASE, secrets: [SECRET] })).toBe(false)
    expect(verifyAbacateDelivery({ rawBody: body, headers: headers({ 'x-webhook-secret': SECRET }), url: URL_BASE, secrets: [SECRET] })).toBe(false)
  })

  it('HMAC de outro corpo (ou do JSON re-serializado) → recusa: a assinatura é do corpo BRUTO', () => {
    const reserialized = Buffer.from(JSON.stringify(JSON.parse(body.toString()), null, 2))
    expect(verifyAbacateDelivery({ rawBody: body, headers: headers({ 'x-webhook-secret': SECRET, 'x-webhook-signature': sign(reserialized) }), url: URL_BASE, secrets: [SECRET] })).toBe(false)
    expect(verifyAbacateDelivery({ rawBody: reserialized, headers: headers({ 'x-webhook-secret': SECRET, 'x-webhook-signature': sign(body) }), url: URL_BASE, secrets: [SECRET] })).toBe(false)
  })

  it('durante a troca do segredo, o anterior continua aceito; segredo vazio da lista nunca casa', () => {
    expect(verifyAbacateDelivery({ rawBody: body, headers: headers({ 'x-webhook-secret': PREVIOUS, 'x-webhook-signature': sign(body) }), url: URL_BASE, secrets: [SECRET, PREVIOUS] })).toBe(true)
    expect(verifyAbacateDelivery({ rawBody: body, headers: headers({ 'x-webhook-secret': '', 'x-webhook-signature': sign(body) }), url: URL_BASE, secrets: ['', SECRET] })).toBe(false)
  })
})
