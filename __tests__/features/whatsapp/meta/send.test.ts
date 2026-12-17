import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ fetch: vi.fn(), beforeMedia: null as null | (() => Promise<void>) }))

vi.mock('@/lib/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))
vi.mock('@/lib/integrations/debug', () => ({ integrationDebug: () => ({ request: vi.fn(), response: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/integrations/config', () => ({ getIntegrationConfig: async () => ({ graphApiVersion: 'v23.0' }) }))
vi.mock('@/features/whatsapp/meta/outbound-media', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/features/whatsapp/meta/outbound-media')>()
  return {
    ...original,
    prepareOutboundMedia: async (...args: Parameters<typeof original.prepareOutboundMedia>) => {
      if (mocks.beforeMedia) await mocks.beforeMedia()
      return original.prepareOutboundMedia(...args)
    },
  }
})

import { sendViaMeta } from '@/features/whatsapp/meta/send'

const NUMBER = { id: 'n1', companyId: 'c1', wabaId: 'W1', phoneNumberId: 'P1', appId: 'A1', accessToken: 'tok', appSecret: 's', situacao: 'conectada' as const, displayPhoneNumber: null }
const text = { type: 'text' as const, text: 'Olá' }
const networkError = (code?: string, name = 'TypeError') => Object.assign(new Error('fetch failed'), { name, ...(code ? { cause: { code } } : {}) })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.beforeMedia = null
  vi.stubGlobal('fetch', mocks.fetch)
})

describe('sendViaMeta — envio e resultado incerto', () => {
  it('aceito pela Meta: devolve o wamid', async () => {
    mocks.fetch.mockResolvedValue(new Response(JSON.stringify({ messages: [{ id: 'wamid.1' }] }), { status: 200 }))
    expect(await sendViaMeta(NUMBER, '5541999990000', text)).toEqual({ status: 'sent', providerMessageId: 'wamid.1', messageType: 'text', dispatchedAt: expect.any(Date) })
    expect(mocks.fetch.mock.calls[0]![0]).toBe('https://graph.facebook.com/v23.0/P1/messages')
  })

  it('tempo limite ou conexão cortada no meio: resultado incerto, não repetível (a Meta pode ter enviado)', async () => {
    mocks.fetch.mockRejectedValueOnce(networkError(undefined, 'TimeoutError'))
    expect(await sendViaMeta(NUMBER, '5541999990000', text)).toMatchObject({ status: 'failed', errorCode: 'SEND_OUTCOME_UNKNOWN', retryable: false })
    mocks.fetch.mockRejectedValueOnce(networkError('ECONNRESET'))
    expect(await sendViaMeta(NUMBER, '5541999990000', text)).toMatchObject({ status: 'failed', errorCode: 'SEND_OUTCOME_UNKNOWN', retryable: false })
  })

  it('conexão recusada ou DNS (nada saiu): Meta indisponível, repetível', async () => {
    mocks.fetch.mockRejectedValueOnce(networkError('ECONNREFUSED'))
    expect(await sendViaMeta(NUMBER, '5541999990000', text)).toMatchObject({ status: 'failed', errorCode: 'META_UNAVAILABLE', retryable: true })
    mocks.fetch.mockRejectedValueOnce(networkError('ENOTFOUND'))
    expect(await sendViaMeta(NUMBER, '5541999990000', text)).toMatchObject({ status: 'failed', errorCode: 'META_UNAVAILABLE', retryable: true })
  })

  it('recusa da Meta (HTTP 400) segue a tabela de erros', async () => {
    mocks.fetch.mockResolvedValue(new Response(JSON.stringify({ error: { code: 131047, message: 'Re-engagement message' } }), { status: 400 }))
    expect(await sendViaMeta(NUMBER, '5541999990000', text)).toMatchObject({ status: 'failed', errorCode: 'CUSTOMER_SERVICE_WINDOW_CLOSED', retryable: false })
  })
})

describe('ZC-90: horário de saída do envio', () => {
  it('é o do POST /messages, depois da preparação da mídia — não o do início da preparação', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      vi.setSystemTime(Date.parse('2026-12-17T10:00:00.100Z'))
      // A preparação da mídia segura o envio até 10:00:00.700 (depois de uma resposta recebida às :00.300).
      mocks.beforeMedia = async () => void vi.setSystemTime(Date.parse('2026-12-17T10:00:00.700Z'))
      let fetchedAt: number | null = null
      mocks.fetch.mockImplementationOnce(async () => {
        fetchedAt = Date.now()
        return new Response(JSON.stringify({ messages: [{ id: 'wamid.2' }] }), { status: 200 })
      })
      const sent = await sendViaMeta(NUMBER, '5541999990000', text)
      expect(sent).toMatchObject({ status: 'sent', dispatchedAt: new Date('2026-12-17T10:00:00.700Z') })
      expect(fetchedAt).toBe(Date.parse('2026-12-17T10:00:00.700Z'))
    } finally {
      vi.useRealTimers()
    }
  })

  it('recusa da Meta não devolve horário de saída', async () => {
    mocks.fetch.mockResolvedValue(new Response(JSON.stringify({ error: { code: 131047, message: 'x' } }), { status: 400 }))
    expect(await sendViaMeta(NUMBER, '5541999990000', text)).not.toHaveProperty('dispatchedAt')
  })
})
