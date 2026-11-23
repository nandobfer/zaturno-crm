import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { memoryCollection } from '../../helpers/mongo-memory'

const mocks = vi.hoisted(() => ({
  state: null as unknown as ReturnType<typeof import('../../helpers/mongo-memory').memoryCollection>,
  writes: [] as Array<Record<string, string | null>>,
  order: [] as string[],
  register: vi.fn(),
  remove: vi.fn(),
  audit: vi.fn(),
  publish: vi.fn(async () => undefined),
  settings: { modo: 'teste', webhookSecret: 'antigo'.padEnd(64, 'x') as string | null, webhookSecretAnterior: null as string | null, webhook: { webhookId: 'wh_old' } as { webhookId: string } | null },
}))

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn(), logAuditAction: mocks.audit, AcaoAuditoria: { ATUALIZAR: 'ATUALIZAR' } }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/pusher/channels', () => ({ publishToChannels: mocks.publish }))
vi.mock('@/lib/db/models/BillingGatewayState', () => ({ get BillingGatewayState() { return mocks.state }, gatewayStateId: (g: string, m: string) => `${g}:${m}` }))
vi.mock('@/lib/integrations/managed-secrets', () => ({
  writeManagedSecrets: vi.fn(async (_id: string, values: Record<string, string | null>) => {
    mocks.order.push(`segredos ${Object.keys(values).join(',')}`)
    mocks.writes.push(values)
  }),
}))
vi.mock('@/lib/integrations/runtime', () => ({ vercelProductionUrl: () => null }))
vi.mock('@/lib/payments/resolve', () => ({
  requirePaymentGateway: async () => ({ gateway: { id: 'abacatepay', registerWebhook: mocks.register, deleteWebhook: mocks.remove }, settings: mocks.settings }),
  secretKeysForMode: () => ({ apiKey: 'apiKeyTeste', atual: 'webhookSecretTeste', anterior: 'webhookSecretAnteriorTeste' }),
}))

import { registerPaymentsWebhook } from '@/features/billing/services/webhook-register'

const actor = { userId: 'admin', authId: 'admin' }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.state = memoryCollection()
  mocks.writes = []
  mocks.order = []
  mocks.settings.webhook = { webhookId: 'wh_old' }
  process.env.NEXT_PUBLIC_APP_URL = 'https://crm.zaturno.test'
  mocks.register.mockImplementation(async () => {
    mocks.order.push('registrar')
    return { webhookId: 'wh_new', url: 'x' }
  })
  mocks.remove.mockImplementation(async () => {
    mocks.order.push('remover antigo')
  })
})
afterEach(() => {
  delete process.env.NEXT_PUBLIC_APP_URL
})

describe('registro do webhook dos Pagamentos (ZC-23, D14)', () => {
  it('sem https público → 400 com a mensagem, sem gravar nada', async () => {
    process.env.NEXT_PUBLIC_APP_URL = 'http://localhost:3000'
    await expect(registerPaymentsWebhook(actor, 'http://localhost:3000')).rejects.toMatchObject({ status: 400, message: 'O webhook precisa de um endereço https público.' })
    expect(mocks.writes).toEqual([])
    expect(mocks.register).not.toHaveBeenCalled()
  })

  it('"Registrar de novo": segredo novo de 64 caracteres gravado ANTES do registro (o antigo segue aceito), cria antes de remover o antigo', async () => {
    const result = await registerPaymentsWebhook(actor, 'https://outro.test')
    expect(result.webhookUrl).toBe('https://crm.zaturno.test/api/webhooks/payments/abacatepay')
    expect(mocks.order).toEqual(['segredos webhookSecretTeste,webhookSecretAnteriorTeste', 'registrar', 'remover antigo', 'segredos webhookSecretAnteriorTeste'])
    const secret = mocks.writes[0]!.webhookSecretTeste!
    expect(secret).toHaveLength(64)
    expect(mocks.writes[0]!.webhookSecretAnteriorTeste).toBe(mocks.settings.webhookSecret)
    expect(mocks.register).toHaveBeenCalledWith({ url: result.webhookUrl, secret })
    expect(mocks.state.docs[0]).toMatchObject({ _id: 'abacatepay:teste', webhookId: 'wh_new', webhookAnteriorId: null })
  })

  it('falha ao criar: restaura os segredos anteriores e nada muda', async () => {
    mocks.register.mockRejectedValueOnce(new Error('timeout'))
    await expect(registerPaymentsWebhook(actor, 'https://x.test')).rejects.toThrow('timeout')
    expect(mocks.writes.at(-1)).toEqual({ webhookSecretTeste: mocks.settings.webhookSecret, webhookSecretAnteriorTeste: null })
    expect(mocks.state.docs).toEqual([])
  })

  it('falha ao remover o antigo: aviso, o anterior continua aceito e fica pendente', async () => {
    mocks.remove.mockRejectedValueOnce(new Error('timeout'))
    const result = await registerPaymentsWebhook(actor, 'https://x.test')
    expect(result.avisoRemocao).toMatch(/continua aceito/)
    expect(mocks.state.docs[0]).toMatchObject({ webhookId: 'wh_new', webhookAnteriorId: 'wh_old' })
  })

  it('o segredo nunca aparece no resultado nem na auditoria', async () => {
    const result = await registerPaymentsWebhook(actor, 'https://x.test')
    const secret = mocks.writes[0]!.webhookSecretTeste!
    expect(JSON.stringify(result)).not.toContain(secret)
    expect(JSON.stringify(mocks.audit.mock.calls)).not.toContain(secret)
    expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'Integracao', entidadeId: 'pagamentos' }))
  })
})
