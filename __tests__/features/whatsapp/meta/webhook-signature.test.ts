import { createHmac } from 'crypto'
import { describe, expect, it } from 'vitest'
import { isAuthenticWebhook, isWellFormedSignature, signatureMatches } from '@/features/whatsapp/meta/webhook-signature'
import { extractWebhookOrigins } from '@/features/whatsapp/meta/webhook-origins'

const sign = (body: string, secret: string) => `sha256=${createHmac('sha256', secret).update(body).digest('hex')}`
const BODY = JSON.stringify({ entry: [{ id: 'W1', changes: [{ value: { metadata: { phone_number_id: 'P1' } } }] }, { id: 'W2', changes: [{ value: { metadata: { phone_number_id: 'P2' } } }] }] })
const raw = Buffer.from(BODY)

describe('assinatura do webhook da Meta', () => {
  it('cabeçalho bem formado: sha256= + 64 hex minúsculos', () => {
    expect(isWellFormedSignature(sign(BODY, 's'))).toBe(true)
    expect(isWellFormedSignature('sha1=abc')).toBe(false)
    expect(isWellFormedSignature(`sha256=${'G'.repeat(64)}`)).toBe(false)
    expect(isWellFormedSignature(null)).toBe(false)
    expect(isWellFormedSignature(undefined)).toBe(false)
  })

  it('bate com qualquer um dos segredos candidatos', () => {
    const header = sign(BODY, 'segredo-b')
    expect(signatureMatches(raw, header, ['segredo-a', 'segredo-b'])).toBe(true)
    expect(signatureMatches(raw, header, ['segredo-a'])).toBe(false)
    expect(signatureMatches(Buffer.from(`${BODY} `), header, ['segredo-b'])).toBe(false)
  })

  it('exige que TODO grupo de origem tenha segredo que bate', () => {
    const header = sign(BODY, 'app-a')
    expect(isAuthenticWebhook(raw, header, [{ id: 'phone:P1', secrets: ['app-a'] }, { id: 'phone:P2', secrets: ['app-a', 'x'] }])).toBe(true)
    // corpo misto com dois números, assinado só pelo app do primeiro
    expect(isAuthenticWebhook(raw, header, [{ id: 'phone:P1', secrets: ['app-a'] }, { id: 'phone:P2', secrets: ['app-b'] }])).toBe(false)
  })

  it('sem grupos, grupo sem segredo ou cabeçalho inválido → recusa', () => {
    const header = sign(BODY, 'app-a')
    expect(isAuthenticWebhook(raw, header, [])).toBe(false)
    expect(isAuthenticWebhook(raw, header, [{ id: 'global', secrets: [] }])).toBe(false)
    expect(isAuthenticWebhook(raw, 'sha256=zz', [{ id: 'global', secrets: ['app-a'] }])).toBe(false)
    expect(isAuthenticWebhook(raw, null, [{ id: 'global', secrets: ['app-a'] }])).toBe(false)
  })
})

describe('extractWebhookOrigins', () => {
  it('entry nula ou de tipo estranho não lança (vira origem vazia)', () => {
    expect(extractWebhookOrigins('{"entry":[null,1,{"id":"W1"}]}')).toEqual([
      { wabaId: null, phoneNumberIds: [] },
      { wabaId: null, phoneNumberIds: [] },
      { wabaId: 'W1', phoneNumberIds: [] },
    ])
  })

  it('WABA de cada entry e phone_number_id dos metadados, sem repetição', () => {
    const body = JSON.stringify({
      entry: [
        { id: 'W1', changes: [{ value: { metadata: { phone_number_id: 'P1' } } }, { value: { metadata: { phone_number_id: 'P1' } } }, { value: {} }] },
        { changes: [{ field: 'message_template_status_update', value: {} }] },
      ],
    })
    expect(extractWebhookOrigins(body)).toEqual([
      { wabaId: 'W1', phoneNumberIds: ['P1'] },
      { wabaId: null, phoneNumberIds: [] },
    ])
  })

  it('JSON inválido ou sem entry → nenhuma origem', () => {
    expect(extractWebhookOrigins('{nao json')).toEqual([])
    expect(extractWebhookOrigins('{"object":"whatsapp_business_account"}')).toEqual([])
    expect(extractWebhookOrigins('null')).toEqual([])
  })
})
