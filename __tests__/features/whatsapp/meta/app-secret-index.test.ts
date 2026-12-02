import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  rows: [] as Array<Record<string, unknown>>,
  find: vi.fn(),
  decrypt: vi.fn(),
  config: vi.fn(),
}))

vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }), logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/crypto/secretBox', () => ({ decryptSecret: mocks.decrypt }))
vi.mock('@/lib/integrations/config', () => ({ getIntegrationConfig: mocks.config }))
vi.mock('@/lib/db/models/WhatsAppNumber', () => ({ WhatsAppNumber: { find: mocks.find } }))

import { APP_SECRET_INDEX_TTL_MS, invalidateAppSecretIndex, resolveWebhookSecretGroups } from '@/features/whatsapp/meta/app-secret-index'

beforeEach(() => {
  vi.clearAllMocks()
  vi.useRealTimers()
  invalidateAppSecretIndex()
  mocks.rows = [
    { companyId: 'c1', phoneNumberId: 'P1', wabaId: 'W1', appSecret: { v: 'sA' } },
    { companyId: 'c2', phoneNumberId: 'P1', wabaId: 'W2', appSecret: { v: 'sB' } },
  ]
  mocks.find.mockImplementation(() => ({ select: () => ({ lean: async () => mocks.rows }) }))
  mocks.decrypt.mockImplementation((box: { v: string }) => {
    if (box.v === 'ruim') throw new Error('indecifrável')
    return box.v
  })
  mocks.config.mockResolvedValue({ zaturnoAppSecret: 'zaturno' })
})

describe('resolveWebhookSecretGroups', () => {
  it('um grupo por número e por WABA conhecidos, com os segredos de todas as empresas', async () => {
    const groups = await resolveWebhookSecretGroups([{ wabaId: 'W1', phoneNumberIds: ['P1'] }])
    expect(groups).toEqual([
      { id: 'phone:P1', secrets: ['sA', 'sB'] },
      { id: 'waba:W1', secrets: ['sA'] },
    ])
  })

  it('entry desconhecida (ou corpo sem origens) → grupo global com o App Secret do Zaturno', async () => {
    expect(await resolveWebhookSecretGroups([{ wabaId: 'W9', phoneNumberIds: ['P9'] }])).toEqual([{ id: 'global', secrets: ['zaturno'] }])
    expect(await resolveWebhookSecretGroups([])).toEqual([{ id: 'global', secrets: ['zaturno'] }])
  })

  it('sem App Secret do Zaturno (ou falha ao ler a integração) → grupo global vazio', async () => {
    mocks.config.mockResolvedValue({})
    expect(await resolveWebhookSecretGroups([{ wabaId: null, phoneNumberIds: [] }])).toEqual([{ id: 'global', secrets: [] }])
    mocks.config.mockRejectedValue(new Error('x'))
    expect(await resolveWebhookSecretGroups([{ wabaId: null, phoneNumberIds: [] }])).toEqual([{ id: 'global', secrets: [] }])
  })

  it('cache de 30 s: a segunda chamada não lê o banco; depois do TTL, relê', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-11-21T10:00:00Z'))
    await resolveWebhookSecretGroups([{ wabaId: 'W1', phoneNumberIds: [] }])
    await resolveWebhookSecretGroups([{ wabaId: 'W1', phoneNumberIds: [] }])
    expect(mocks.find).toHaveBeenCalledTimes(1)
    vi.setSystemTime(new Date(Date.now() + APP_SECRET_INDEX_TTL_MS + 1))
    await resolveWebhookSecretGroups([{ wabaId: 'W1', phoneNumberIds: [] }])
    expect(mocks.find).toHaveBeenCalledTimes(2)
  })

  it('invalidateAppSecretIndex força nova leitura (número recém-cadastrado passa a ser conhecido)', async () => {
    expect(await resolveWebhookSecretGroups([{ wabaId: 'W3', phoneNumberIds: ['P3'] }])).toEqual([{ id: 'global', secrets: ['zaturno'] }])
    mocks.rows = [...mocks.rows, { companyId: 'c3', phoneNumberId: 'P3', wabaId: 'W3', appSecret: { v: 'sC' } }]
    invalidateAppSecretIndex()
    expect(await resolveWebhookSecretGroups([{ wabaId: 'W3', phoneNumberIds: ['P3'] }])).toEqual([
      { id: 'phone:P3', secrets: ['sC'] },
      { id: 'waba:W3', secrets: ['sC'] },
    ])
    expect(mocks.find).toHaveBeenCalledTimes(2)
  })

  it('ZC-81: número do Cadastro incorporado (cópia do App Secret do Zaturno) autentica o evento assinado pelo App do Zaturno', async () => {
    const { createHmac } = await import('node:crypto')
    const { isAuthenticWebhook } = await import('@/features/whatsapp/meta/webhook-signature')
    mocks.rows = [{ companyId: 'c1', phoneNumberId: 'P5', wabaId: 'W5', origem: 'embedded_signup', appSecret: { v: 'zaturno' } }]
    const body = Buffer.from(JSON.stringify({ entry: [{ id: 'W5', changes: [{ field: 'messages', value: { metadata: { phone_number_id: 'P5' } } }] }] }))
    const groups = await resolveWebhookSecretGroups([{ wabaId: 'W5', phoneNumberIds: ['P5'] }])
    const signed = (secret: string) => `sha256=${createHmac('sha256', secret).update(body).digest('hex')}`
    expect(isAuthenticWebhook(body, signed('zaturno'), groups)).toBe(true)
    expect(isAuthenticWebhook(body, signed('outro-app'), groups)).toBe(false)
  })

  it('segredo indecifrável é ignorado, mas o número continua conhecido (sem cair no global)', async () => {
    mocks.rows = [{ companyId: 'c1', phoneNumberId: 'P1', wabaId: 'W1', appSecret: { v: 'ruim' } }]
    expect(await resolveWebhookSecretGroups([{ wabaId: 'W1', phoneNumberIds: ['P1'] }])).toEqual([
      { id: 'phone:P1', secrets: [] },
      { id: 'waba:W1', secrets: [] },
    ])
  })
})
