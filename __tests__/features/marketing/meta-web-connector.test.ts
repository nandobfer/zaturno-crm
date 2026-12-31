import { Types } from 'mongoose'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/crypto/secretBox', () => ({ decryptSecret: (box: { v: string } | null) => { if (!box) throw new Error('sem chave'); return box.v }, encryptSecret: (v: string) => ({ v }) }))

import { webOutcome, webSimulation, webTransmission } from '@/features/marketing/conversions/destinations/meta-web/connector'

/** Conector da Meta Ads (ZC-99) com a Graph API simulada. */

const fetchMock = vi.fn()
const reply = (status: number, body: unknown, headers = {}) => new Response(JSON.stringify(body), { status, headers })
const avaliacao = { verificadaEm: new Date(), elegivel: true, impedimentos: [] as string[], consentimentos: [], sinaisAusentes: [], prazo: { limiteEm: null, expirado: false } }
const envelope = { evento: { acontecimento: 'submissao_site' }, momento: { ocorridaEm: new Date('2026-12-31T11:00:00Z') }, valor: null, origem: { canalConversao: 'site' } }
const holder = (over = {}) => ({ current: { connection: { _id: new Types.ObjectId(), datasetId: '111', credencial: { v: 'token-secreto' } }, eventId: 'envio-1', pagina: 'https://acme.com.br/', correspondencia: { ph: ['hash'], client_user_agent: 'Mozilla' }, snapshot: { envelope, avaliacao }, ...over } }) as never
const request = (fresh: unknown = { envelope, avaliacao }) => ({ envelope, avaliacao, revalidar: vi.fn(async () => fresh) }) as never

beforeEach(() => {
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => vi.unstubAllGlobals())

describe('transmissão', () => {
  it('manda um evento por chamada, com o token só no cabeçalho, depois de autorizar a saída', async () => {
    fetchMock.mockResolvedValue(reply(200, { events_received: 1, messages: [] }))
    const before = vi.fn(async () => expect(fetchMock).not.toHaveBeenCalled())
    expect(await webTransmission(holder(), 'Lead', undefined, before).processar(request())).toEqual({ tipo: 'concluido', modo: 'transmissao', situacao: 'aceito', impedimentos: [] })
    expect(before).toHaveBeenCalledOnce()
    const [url, init] = fetchMock.mock.calls[0]!
    expect(url).toMatch(/\/v27\.0\/111\/events$/)
    expect(init.headers.Authorization).toBe('Bearer token-secreto')
    const body = JSON.parse(init.body)
    expect(body.data).toHaveLength(1)
    expect(body.data[0]).toMatchObject({ event_name: 'Lead', event_id: 'envio-1', action_source: 'website' })
    expect(body).not.toHaveProperty('test_event_code')
    expect(init.body).not.toContain('token-secreto')
  })

  it('impedimento novo, revisão substituída ou credencial ilegível: nada sai', async () => {
    const blocked = { envelope, avaliacao: { ...avaliacao, impedimentos: ['compartilhamento_ausente'] } }
    expect(await webTransmission(holder(), 'Lead').processar(request(blocked))).toMatchObject({ situacao: 'bloqueado' })
    expect(await webTransmission(holder(), 'Lead').processar(request(null))).toMatchObject({ tipo: 'falha', motivo: 'substituida' })
    const unreadable = holder({ connection: { _id: new Types.ObjectId(), datasetId: '111', credencial: null } })
    expect(await webTransmission(unreadable, 'Lead').processar(request())).toMatchObject({ motivo: 'credencial_invalida' })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('sem resposta é incerto; conexão recusada pode repetir', async () => {
    fetchMock.mockRejectedValueOnce(new DOMException('timeout', 'TimeoutError'))
    expect(await webTransmission(holder(), 'Lead').processar(request())).toEqual({ tipo: 'incerto', motivo: 'sem_confirmacao' })
    fetchMock.mockRejectedValueOnce(new TypeError('fetch failed', { cause: { code: 'ECONNREFUSED' } }))
    expect(await webTransmission(holder(), 'Lead').processar(request())).toMatchObject({ tipo: 'falha', definitiva: false, motivo: 'rede' })
    fetchMock.mockResolvedValueOnce(reply(429, {}, { 'retry-after': '30' }))
    expect(await webTransmission(holder(), 'Lead').processar(request())).toMatchObject({ definitiva: false, motivo: 'limite', esperarMs: 30_000 })
  })
})

describe('resposta da Meta', () => {
  it('aceite com avisos continua aceito; contagem ausente não comprova', () => {
    expect(webOutcome({ ok: true, data: { events_received: 1, messages: ['aviso'] } })).toMatchObject({ situacao: 'aceito', motivo: 'aceito_com_avisos' })
    expect(webOutcome({ ok: true, data: {} })).toMatchObject({ tipo: 'incerto' })
  })

  it('conjunto de dados fora do alcance suspende o vínculo', () => {
    expect(webOutcome({ ok: false, falha: 'recusado', esperarMs: null, ativoInvalido: true })).toEqual({ tipo: 'falha', definitiva: true, motivo: 'associacao_invalida' })
  })
})

it('a simulação nunca chama a Meta', async () => {
  expect(await webSimulation(holder(), 'Lead').processar(request())).toMatchObject({ situacao: 'simulado' })
  expect(fetchMock).not.toHaveBeenCalled()
})
