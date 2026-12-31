import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Types } from 'mongoose'

vi.mock('@/features/marketing/conversions/destinations/meta-whatsapp/connection-service', () => ({}))
vi.mock('@/lib/crypto/secretBox', () => ({ decryptSecret: (box: { valor: string }) => { if (!box.valor) throw new Error('ilegível'); return box.valor } }))

import { simulationConnector, transmissionConnector } from '@/features/marketing/conversions/destinations/meta-whatsapp/connector'
import { checkAssets } from '@/features/marketing/conversions/destinations/meta-whatsapp/verification-service'
import { classifyFailure, metaListHas, sendMetaEvent } from '@/features/marketing/conversions/destinations/meta-whatsapp/graph-client'
import { interpretSend } from '@/features/marketing/conversions/destinations/meta-whatsapp/outcome'
import { buildMetaEvent } from '@/features/marketing/conversions/destinations/meta-whatsapp/payload'

/** Contrato com a Meta (ZC-100), com a rede simulada: evento, respostas, incerteza e revalidação antes da chamada. */

const TOKEN = 'token-publicitario'
const CLICK = 'AbC-Clique_Original=='
const ocorridaEm = new Date('2026-12-30T15:00:00.900Z')
const network = vi.fn()
const reply = (status: number, body: unknown, headers: Record<string, string> = {}) => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers })

const snapshot = (acontecimento = 'venda', impedimentos: string[] = [], expirado = false) => ({
  envelope: { evento: { acontecimento }, momento: { ocorridaEm }, valor: acontecimento === 'venda' ? { total: 1250.9, moeda: 'BRL' } : null },
  avaliacao: { impedimentos, elegivel: impedimentos.length === 0 && !expirado, prazo: { limiteEm: new Date('2027-01-06T15:00:00Z'), expirado } },
})
const caseOf = (snap = snapshot(), credencial: object = { valor: TOKEN }) => ({ connection: { _id: new Types.ObjectId(), datasetId: '777777', wabaId: 'waba-1', contaAnuncios: '55555', credencial }, resolved: { ctwaClid: CLICK, anuncioId: '900' }, snapshot: snap }) as never
const transmit = (item = caseOf(), revalidar: () => Promise<unknown> = async () => snapshot(), onHttp = vi.fn()) => ({
  onHttp,
  outcome: transmissionConnector({ current: item }, 'Purchase', onHttp).processar({ ...snapshot(), revalidar } as never),
})

const sent = () => network.mock.calls.filter(([url]) => String(url).endsWith('/events'))
const owner = (account: unknown = '55555') => reply(200, { id: '900', account_id: account })

beforeEach(() => {
  network.mockReset()
  vi.stubGlobal('fetch', network)
})
afterEach(() => vi.unstubAllGlobals())

describe('evento', () => {
  it('compra: só os campos do contrato, com o horário do fato e o clique original', async () => {
    network.mockResolvedValueOnce(owner()).mockResolvedValueOnce(reply(200, { events_received: 1 }))
    const { outcome, onHttp } = transmit()
    expect(await outcome).toEqual({ tipo: 'concluido', modo: 'transmissao', situacao: 'aceito', impedimentos: [] })
    expect(onHttp).toHaveBeenCalledTimes(1)
    expect(String(network.mock.calls[0]![0])).toMatch(/\/v27\.0\/900\?fields=id,account_id$/)
    const [url, init] = sent()[0]!
    expect(url).toMatch(/\/v27\.0\/777777\/events$/)
    expect(init.headers.Authorization).toBe(`Bearer ${TOKEN}`)
    expect(JSON.parse(init.body)).toEqual({
      data: [{
        event_name: 'Purchase', event_time: Math.floor(ocorridaEm.getTime() / 1000), action_source: 'business_messaging', messaging_channel: 'whatsapp',
        user_data: { whatsapp_business_account_id: 'waba-1', ctwa_clid: CLICK }, custom_data: { value: 1250.9, currency: 'BRL' },
      }],
    })
  })

  it('qualificação vai sem valor; acontecimento incompatível não vira evento', () => {
    const target = { eventoMeta: 'QualifiedLead' as const, wabaId: 'w', ctwaClid: CLICK }
    expect(buildMetaEvent(snapshot('entrada_coluna').envelope as never, target)).not.toHaveProperty('custom_data')
    expect(() => buildMetaEvent(snapshot('venda').envelope as never, target)).toThrow()
  })

  it('a simulação monta o evento e não usa a rede', async () => {
    const run = (item: never) => simulationConnector({ current: item }, 'Purchase').processar({ ...(item as { snapshot: object }).snapshot, revalidar: vi.fn() } as never)
    expect(await run(caseOf())).toMatchObject({ tipo: 'concluido', situacao: 'simulado' })
    expect(await run(caseOf(snapshot('venda', ['sem_comprovacao'])))).toMatchObject({ tipo: 'suspenso', situacao: 'aguardando' })
    expect(await run(caseOf(snapshot('venda', ['outro_canal'])))).toMatchObject({ tipo: 'concluido', situacao: 'bloqueado', impedimentos: ['outro_canal'] })
    expect(await run(caseOf(snapshot('venda', [], true)))).toMatchObject({ tipo: 'suspenso', situacao: 'expirado', impedimentos: ['prazo_vencido'] })
    expect(network).not.toHaveBeenCalled()
  })
})

describe('revalidação antes da chamada', () => {
  it('revogação, correção da venda e credencial ilegível impedem a chamada', async () => {
    network.mockImplementation(async () => owner())
    expect(await transmit(caseOf(), async () => snapshot('venda', ['autorizacao_encerrada'])).outcome).toMatchObject({ situacao: 'bloqueado', impedimentos: ['autorizacao_encerrada'] })
    expect(await transmit(caseOf(), async () => null).outcome).toMatchObject({ tipo: 'falha', definitiva: true, motivo: 'substituida' })
    expect(await transmit(caseOf(snapshot(), {})).outcome).toMatchObject({ tipo: 'falha', definitiva: true, motivo: 'credencial_invalida' })
    expect(sent()).toHaveLength(0)
  })
})

describe('conta dona do anúncio', () => {
  it.each<[string, () => unknown, object]>([
    ['outra conta para o mesmo número', () => owner('66666'), { situacao: 'bloqueado', impedimentos: ['anunciante_divergente'] }],
    ['resposta sem a conta', () => reply(200, { id: '900' }), { situacao: 'bloqueado', impedimentos: ['anunciante_nao_comprovado'] }],
    ['anúncio que a credencial não lê', () => reply(403, { error: { code: 200 } }), { situacao: 'bloqueado', impedimentos: ['anunciante_nao_comprovado'] }],
    ['Meta fora do ar', () => reply(500, {}), { tipo: 'falha', definitiva: false, motivo: 'rede' }],
    ['credencial vencida', () => reply(400, { error: { code: 190 } }), { tipo: 'falha', definitiva: true, motivo: 'credencial_invalida' }],
  ])('%s: nada é enviado', async (_name, response, expected) => {
    network.mockResolvedValue(response())
    expect(await transmit().outcome).toMatchObject(expected)
    expect(sent()).toHaveLength(0)
  })
})

describe('verificação dos ativos', () => {
  const assets = { wabaId: 'waba-1', phoneNumberId: 'p1', datasetId: '777777', contaAnuncios: '55555' }
  const graph = (overrides: Record<string, () => unknown> = {}) => network.mockImplementation(async (url: string) => {
    const path = new URL(url).pathname.replace('/v27.0/', '')
    const replies: Record<string, () => unknown> = {
      'me/permissions': () => reply(200, { data: ['whatsapp_business_management', 'whatsapp_business_manage_events'].map((permission) => ({ permission, status: 'granted' })) }),
      '777777': () => reply(200, { id: '777777' }),
      'waba-1/dataset': () => reply(200, { id: '777777' }),
      'waba-1/phone_numbers': () => reply(200, { data: [{ id: 'p1' }] }),
      'act_55555/adspixels': () => reply(200, { data: [{ id: '777777' }] }),
      ...overrides,
    }
    return replies[path]!()
  })

  it('recupera o conjunto de dados pelo GET documentado, sem criar nada', async () => {
    graph()
    expect(Object.values((await checkAssets(assets, TOKEN)).itens)).toEqual(['ok', 'ok', 'ok', 'ok', 'ok'])
    const [url, init] = network.mock.calls.find(([item]) => String(item).includes('/dataset'))!
    expect(url).toMatch(/^https:\/\/graph\.facebook\.com\/v27\.0\/waba-1\/dataset$/)
    for (const [, options] of network.mock.calls) expect(options.method ?? 'GET').toBe('GET')
    expect(init.body).toBeUndefined()
  })

  it('só a busca concluída comprova a ausência', async () => {
    graph({ 'waba-1/phone_numbers': () => reply(200, { data: [] }), 'waba-1/dataset': () => reply(200, { id: '888888' }) })
    expect((await checkAssets(assets, TOKEN)).itens).toMatchObject({ numero: 'divergente', conta_whatsapp: 'divergente' })
  })

  it.each<[string, Record<string, () => unknown>]>([
    ['corpo nulo', { 'waba-1/phone_numbers': () => reply(200, 'null') }],
    ['lista ausente', { 'waba-1/phone_numbers': () => reply(200, {}) }],
    ['item sem id', { 'waba-1/phone_numbers': () => reply(200, { data: [null] }) }],
    ['próxima página sem cursor', { 'waba-1/phone_numbers': () => reply(200, { data: [{ id: 'x' }], paging: { next: 'y' } }) }],
    ['cursor que não avança', { 'waba-1/phone_numbers': () => reply(200, { data: [{ id: 'x' }], paging: { next: 'y', cursors: { after: 'c' } } }) }],
    ['menos itens que o total', { 'act_55555/adspixels': () => reply(200, { data: [{ id: 'x' }], summary: { total_count: 2 } }) }],
    ['mais itens que o total', { 'act_55555/adspixels': () => reply(200, { data: [{ id: 'x' }, { id: 'y' }], summary: { total_count: 1 } }) }],
    ['lista vazia com total', { 'act_55555/adspixels': () => reply(200, { data: [], summary: { total_count: 1 } }) }],
    ['conjunto de dados sem id', { 'waba-1/dataset': () => reply(200, {}) }],
  ])('%s: erro, sem virar divergência', async (_name, overrides) => {
    graph(overrides)
    await expect(checkAssets(assets, TOKEN)).rejects.toMatchObject({ status: 502, code: 'META_UNAVAILABLE' })
  })

  it('mais páginas que o teto também não provam a ausência', async () => {
    let page = 0
    graph({ 'waba-1/phone_numbers': () => reply(200, { data: [{ id: 'x' }], paging: { next: 'y', cursors: { after: `c${(page += 1)}` } } }) })
    await expect(checkAssets(assets, TOKEN)).rejects.toMatchObject({ status: 502 })
  })
})

describe('respostas da Meta', () => {
  const send = () => sendMetaEvent('777777', TOKEN, {} as never).then(interpretSend)

  it.each<[string, () => unknown, object]>([
    ['2xx sem contagem', () => reply(200, {}), { tipo: 'incerto' }],
    ['2xx ilegível', () => reply(200, '<html>'), { tipo: 'incerto' }],
    ['erro interno', () => reply(500, {}), { tipo: 'incerto' }],
    ['credencial vencida', () => reply(400, { error: { code: 190 } }), { tipo: 'suspenso', motivo: 'credencial_invalida' }],
    ['permissão retirada', () => reply(403, { error: { code: 200 } }), { tipo: 'suspenso', motivo: 'permissao_negada' }],
    ['evento recusado', () => reply(400, { error: { code: 100, message: 'texto da Meta' } }), { tipo: 'recusado', motivo: 'recusado' }],
    ['limite', () => reply(429, {}, { 'retry-after': '90' }), { tipo: 'repetir', motivo: 'limite', esperarMs: 90_000 }],
  ])('%s', async (_name, response, expected) => {
    network.mockResolvedValue(response())
    const outcome = await send()
    expect(outcome).toMatchObject(expected)
    expect(JSON.stringify(outcome)).not.toContain('texto da Meta')
  })

  it('só repete quando a requisição não saiu; tempo esgotado é incerto', async () => {
    network.mockRejectedValueOnce(Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNREFUSED' } }))
    expect(await send()).toMatchObject({ tipo: 'repetir', motivo: 'rede' })
    network.mockRejectedValueOnce(new DOMException('tempo', 'TimeoutError'))
    expect(await send()).toMatchObject({ tipo: 'incerto' })
    network.mockRejectedValueOnce(Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNRESET' } }))
    expect(await send()).toMatchObject({ tipo: 'incerto' })
  })

  it('o limite por código vence o status', () => {
    expect(classifyFailure(400, { error: { code: 613 } })).toBe('limite')
  })

  it('o total anunciado só na primeira página vale até a última', async () => {
    const pages = (total: number, last: string[] = ['2']) => network.mockResolvedValueOnce(reply(200, { data: [{ id: '1' }], summary: { total_count: total }, paging: { next: 'x', cursors: { after: 'c1' } } })).mockResolvedValueOnce(reply(200, { data: last.map((id) => ({ id })) }))
    const search = () => metaListHas('waba/phone_numbers', TOKEN, '9')
    pages(3)
    expect(await search()).toMatchObject({ ok: false })
    pages(1)
    expect(await search()).toMatchObject({ ok: false })
    pages(2, ['1'])
    expect(await search()).toMatchObject({ ok: false })
    pages(2)
    expect(await search()).toEqual({ ok: true, found: false })
    network.mockResolvedValueOnce(reply(200, { data: [], summary: { total_count: 0 } }))
    expect(await search()).toEqual({ ok: true, found: false })
  })

  it('procura o ativo nas páginas seguintes', async () => {
    network.mockResolvedValueOnce(reply(200, { data: [{ id: '1' }], paging: { next: 'x', cursors: { after: 'c1' } } })).mockResolvedValueOnce(reply(200, { data: [{ id: '2' }] }))
    expect(await metaListHas('waba/phone_numbers', TOKEN, '2')).toEqual({ ok: true, found: true })
    expect(network.mock.calls[1]![0]).toContain('after=c1')
  })
})
