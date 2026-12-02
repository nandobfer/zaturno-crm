import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ config: vi.fn(), graph: vi.fn(), distinct: vi.fn(), state: null as Record<string, unknown> | null }))

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/integrations/config', () => ({ getIntegrationConfig: mocks.config }))
vi.mock('@/lib/db/models/WhatsAppNumber', () => ({ WhatsAppNumber: { distinct: mocks.distinct } }))
vi.mock('@/lib/db/models/MetaWebhookState', () => ({ MetaWebhookState: { findById: () => ({ lean: async () => mocks.state }) } }))
vi.mock('@/features/whatsapp/meta/graph-client', () => ({ graphRequest: mocks.graph, graphApiVersion: async () => 'v23.0' }))

import { testMeta } from '@/features/whatsapp/meta/tester'

const run = () => testMeta({ emit: vi.fn(), signal: new AbortController().signal } as never)

beforeEach(() => {
  vi.clearAllMocks()
  // Três números em duas empresas (ZC-37): o texto conta EMPRESAS distintas.
  mocks.distinct.mockResolvedValue(['co1', 'co2'])
  mocks.config.mockResolvedValue({ inboundMediaMode: 'storage', webhookVerifyToken: 'tok' })
})

describe('teste de conexão da integração Meta', () => {
  it('sem token de verificação do webhook falha com o motivo', async () => {
    mocks.config.mockResolvedValue({ inboundMediaMode: 'storage' })
    await expect(run()).rejects.toThrow(/Token de verificação do webhook não definido/)
  })

  it('só com o token: pronta para receber, sem chamar a Meta', async () => {
    const emit = vi.fn()
    expect(await testMeta({ emit, signal: new AbortController().signal } as never)).toBe('Integração Meta pronta para receber o webhook')
    expect(mocks.distinct).toHaveBeenCalledWith('companyId')
    expect(emit).toHaveBeenCalledWith('info', '2 empresa(s) com número cadastrado')
    expect(mocks.graph).not.toHaveBeenCalled()
  })

  it('com o App do Zaturno: valida o app na Graph com o app token; recusa 190 vira mensagem pt-BR', async () => {
    mocks.config.mockResolvedValue({ inboundMediaMode: 'storage', webhookVerifyToken: 'tok', zaturnoAppId: '123', zaturnoAppSecret: 'sec' })
    mocks.graph.mockResolvedValue({ ok: true, status: 200, data: { id: '123', name: 'Zaturno' } })
    expect(await run()).toBe('Integração Meta pronta e App do Zaturno válido')
    expect(mocks.graph).toHaveBeenCalledWith('123', expect.objectContaining({ query: { fields: 'id,name', access_token: '123|sec' } }))
    mocks.graph.mockResolvedValue({ ok: false, error: { httpStatus: 400, code: 190, message: 'x' } })
    await expect(run()).rejects.toThrow('App ID ou App Secret do Zaturno recusados pela Meta')
    mocks.config.mockResolvedValue({ inboundMediaMode: 'storage', webhookVerifyToken: 'tok', zaturnoAppId: 'abc', zaturnoAppSecret: 'sec' })
    await expect(run()).rejects.toThrow(/use só dígitos/)
  })

  it('ZC-81: informa se o Cadastro incorporado está disponível (Config ID e versão do SDK)', async () => {
    const emit = vi.fn()
    mocks.graph.mockResolvedValue({ ok: true, status: 200, data: { id: '123', name: 'Zaturno' } })
    mocks.config.mockResolvedValue({ inboundMediaMode: 'storage', webhookVerifyToken: 'tok', zaturnoAppId: '123', zaturnoAppSecret: 'sec', embeddedSignupConfigId: '1471217707689297', sdkVersion: 'v27.0' })
    await testMeta({ emit, signal: new AbortController().signal } as never)
    expect(emit).toHaveBeenCalledWith('success', 'Cadastro incorporado disponível (Config ID 1471217707689297, SDK v27.0)')
    mocks.config.mockResolvedValue({ inboundMediaMode: 'storage', webhookVerifyToken: 'tok', zaturnoAppId: '123', zaturnoAppSecret: 'sec', embeddedSignupConfigId: '', sdkVersion: 'v27.0' })
    await testMeta({ emit, signal: new AbortController().signal } as never)
    expect(emit).toHaveBeenCalledWith('warn', 'Cadastro incorporado indisponível: informe o Config ID (só dígitos)')
  })
})
