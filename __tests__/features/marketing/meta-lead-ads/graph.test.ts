import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ warn: vi.fn(), fetch: vi.fn() }))
vi.mock('@/lib/logger', () => ({ logger: { warn: mocks.warn, info: vi.fn(), error: vi.fn() }, loggerFor: () => ({ warn: mocks.warn, info: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/integrations/config', () => ({ getIntegrationConfig: async () => ({ graphApiVersion: 'v23.0' }) }))

import { listPageForms, readForm, readSubmission, subscribeLeadgen, unsubscribeLeadgen } from '@/features/marketing/meta-lead-ads/graph/api'
import { classifyGraphFailure } from '@/features/marketing/meta-lead-ads/graph/client'

const reply = (body: string, status = 200) => new Response(body, { status })
const subscribed = (...fields: string[]) => reply(JSON.stringify({ data: [{ id: 'app', subscribed_fields: fields }] }))

beforeEach(() => {
  vi.clearAllMocks()
  mocks.fetch.mockReset()
  vi.stubGlobal('fetch', mocks.fetch)
})
afterEach(() => vi.unstubAllGlobals())

describe('Graph dos formulários', () => {
  it('sem acesso aos dados do anúncio, lê o pedido comercial assim mesmo, com os ids exatos', async () => {
    mocks.fetch.mockResolvedValueOnce(reply('{"error":{"code":200,"message":"Requires ads"}}', 403))
    mocks.fetch.mockResolvedValueOnce(reply('{"id":1,"form_id":90071992547409931,"field_data":[{"name":"email","values":["a@b.co"]}],"custom_disclaimer_responses":[{"checkbox_key":"c1","is_checked":"1"},{"checkbox_key":"c2","is_checked":""}]}'))
    const read = await readSubmission('777', 'tok')
    expect(read).toMatchObject({ ok: true, data: { formId: '90071992547409931', campanha: null, autorizacoes: [{ aviso: 'c1', marcada: true }, { aviso: 'c2', marcada: false }] } })
  })

  it('o log da falha não leva id do lead, token nem a mensagem da Meta', async () => {
    mocks.fetch.mockImplementation(async () => reply('{"error":{"code":190,"message":"segredo da pessoa"}}', 400))
    expect(await readSubmission('777888999', 'tok-secreto')).toEqual({ ok: false, falha: 'acesso' })
    const logged = JSON.stringify(mocks.warn.mock.calls)
    for (const secret of ['777888999', 'tok-secreto', 'segredo da pessoa']) expect(logged).not.toContain(secret)
  })

  it('separa acesso, falha temporária e recurso ausente', () => {
    const kind = (code: number | undefined, httpStatus: number, subcode?: number) => classifyGraphFailure({ code, httpStatus, subcode, message: '' })
    expect([kind(190, 400), kind(4, 400), kind(100, 400, 33), kind(undefined, 500), kind(undefined, 0), kind(100, 400)]).toEqual(['acesso', 'temporaria', 'ausente', 'temporaria', 'temporaria', 'recusada'])
  })

  it('assinar mantém os campos que o app já recebia e só vale com a confirmação da Meta', async () => {
    mocks.fetch.mockResolvedValueOnce(subscribed('feed')).mockResolvedValueOnce(reply('{"success":true}')).mockResolvedValueOnce(subscribed('feed'))
    expect(await subscribeLeadgen('p', 'tok', 'app')).toEqual({ ok: true, data: false })
    expect((mocks.fetch.mock.calls[1][0] as URL).searchParams.get('subscribed_fields')).toBe('feed,leadgen')
  })

  it('lista vazia da Meta vale; resposta sem a coleção ou paginação sem cursor não', async () => {
    mocks.fetch.mockResolvedValueOnce(reply('{"data":[]}'))
    expect(await listPageForms('p', 'tok')).toEqual({ ok: true, data: [] })
    for (const body of ['{}', '{"data":null}', '{"data":[{"id":"1"}],"paging":{"next":"https://x"}}']) {
      mocks.fetch.mockResolvedValueOnce(reply(body))
      expect(await listPageForms('p', 'tok')).toEqual({ ok: false, falha: 'temporaria' })
    }
    mocks.fetch.mockResolvedValueOnce(reply('{"id":"1"}'))
    expect(await readForm('1', 'tok')).toEqual({ ok: false, falha: 'temporaria' })
  })

  it('desconectar tira só o leadgen', async () => {
    mocks.fetch.mockResolvedValueOnce(subscribed('feed', 'leadgen')).mockResolvedValueOnce(reply('{"success":true}'))
    await unsubscribeLeadgen('p', 'tok', 'app')
    expect(mocks.fetch.mock.calls[1][1]).toMatchObject({ method: 'POST' })
    expect((mocks.fetch.mock.calls[1][0] as URL).searchParams.get('subscribed_fields')).toBe('feed')
  })
})
