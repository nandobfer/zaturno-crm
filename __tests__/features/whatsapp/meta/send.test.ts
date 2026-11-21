import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ fetch: vi.fn() }))

vi.mock('@/lib/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))
vi.mock('@/lib/integrations/debug', () => ({ integrationDebug: () => ({ request: vi.fn(), response: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/integrations/config', () => ({ getIntegrationConfig: async () => ({ graphApiVersion: 'v23.0' }) }))

import { sendViaMeta } from '@/features/whatsapp/meta/send'

const NUMBER = { id: 'n1', companyId: 'c1', wabaId: 'W1', phoneNumberId: 'P1', appId: 'A1', accessToken: 'tok', appSecret: 's', situacao: 'conectada' as const, displayPhoneNumber: null }
const text = { type: 'text' as const, text: 'Olá' }
const networkError = (code?: string, name = 'TypeError') => Object.assign(new Error('fetch failed'), { name, ...(code ? { cause: { code } } : {}) })

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal('fetch', mocks.fetch)
})

describe('sendViaMeta — envio e resultado incerto', () => {
  it('aceito pela Meta: devolve o wamid', async () => {
    mocks.fetch.mockResolvedValue(new Response(JSON.stringify({ messages: [{ id: 'wamid.1' }] }), { status: 200 }))
    expect(await sendViaMeta(NUMBER, '5541999990000', text)).toEqual({ status: 'sent', providerMessageId: 'wamid.1', messageType: 'text' })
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
