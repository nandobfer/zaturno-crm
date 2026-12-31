/** @vitest-environment happy-dom */

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/** Script público dos sites (ZC-94), executado como o navegador executa. */
const SOURCE = readFileSync(join(process.cwd(), 'public/marketing/v1.js'), 'utf8')
const API = 'https://crm.test/api/entrada/v1/acme/marketing/sites/site-publico'
const STORE = 'zaturno:origem:site-publico'
const GRANT = ['consentimento', { atribuicao: true, textos: { atribuicao: 1 }, referencia: 'cmp-1' }]

type Win = Window & Record<string, unknown> & { zaturnoMarketing: { push: (command: unknown) => void; atribuicao: () => { visitas: Array<Record<string, never>> } | null; confirmar: (id: string, data?: unknown) => void } }
const win = window as unknown as Win
const requests: Array<{ path: string; body: Record<string, never> | null }> = []
let config: Record<string, unknown>
let captureStatus = 202
let native: { push: typeof history.pushState; replace: typeof history.replaceState }
let listeners: Array<[string, EventListenerOrEventListenerObject, unknown]> = []

const form = (extra: object = {}) => ({ id: 'contato', seletor: '', confirmacao: 'evento', confirmacaoValor: '', mapeamento: { nome: 'nome', celular: 'fone', telefone: '', email: '', cargo: 'segredo' }, ...extra })
const flush = () => new Promise((resolve) => setTimeout(resolve, 15))
const captures = () => requests.filter((item) => item.path.endsWith('/captura')).map((item) => item.body!)
const visit = (url: string) => native.replace.call(history, null, '', url)

async function load(queue: unknown[] = []) {
  delete win.__zaturnoMarketing
  win.zaturnoMarketing = queue as never
  const tag = document.createElement('div')
  tag.setAttribute('data-site', 'site-publico')
  tag.setAttribute('data-empresa', 'acme')
  Object.defineProperty(tag, 'src', { value: 'https://crm.test/marketing/v1.js' })
  Object.defineProperty(document, 'currentScript', { value: tag, configurable: true })
  new Function(SOURCE)()
  await flush()
}
const submitForm = () => {
  const event = new Event('submit', { bubbles: true, cancelable: true })
  document.querySelector('form')!.dispatchEvent(event)
  return event
}

beforeEach(() => {
  requests.length = 0
  captureStatus = 202
  localStorage.clear()
  sessionStorage.clear()
  delete win.dataLayer
  native = { push: history.pushState, replace: history.replaceState }
  const add = document.addEventListener.bind(document)
  vi.spyOn(document, 'addEventListener').mockImplementation(((type: string, listener: EventListener, options: unknown) => {
    listeners.push([type, listener, options])
    add(type, listener, options as never)
  }) as never)
  document.body.innerHTML = '<form data-zaturno-form="contato"><input name="nome" value="Maria"><input name="fone" value="(45) 99988-7766"><input name="segredo" type="password" value="senha123"><input name="cartao" value="4111"></form>'
  config = { ativo: true, coleta: true, sessao: 'sessao', textos: { atribuicao: 1, compartilhamento: null }, armazenamentoDias: 90, manifestacaoRevogada: false, formularios: [form()] }
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const path = String(url).replace(API, '')
    requests.push({ path, body: init?.body ? JSON.parse(String(init.body)) : null })
    const reply = (status: number, data: unknown) => ({ ok: status < 400, status, json: async () => ({ success: true, data }) })
    if (path.startsWith('/config')) return reply(200, { ...config, agora: new Date().toISOString() })
    if (path === '/consentimento') return reply(200, { comprovante: 'comprovante-1', manifestacaoId: 'm1', manifestadaEm: new Date(Date.now() - 5).toISOString() })
    return reply(path.endsWith('/captura') ? captureStatus : 202, { recebido: true })
  }))
  visit('/oferta?utm_source=google&utm_campaign=Verao&utm_id=AbC&gclid=Clique1&email=maria@exemplo.com#topo')
})
afterEach(() => {
  for (const [type, listener, options] of listeners) document.removeEventListener(type, listener, options as never)
  listeners = []
  history.pushState = native.push
  history.replaceState = native.replace
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('consentimento e origem', () => {
  it('sem autorização não guarda nada publicitário, e o envio comercial segue sem origem', async () => {
    await load()
    expect(localStorage.length).toBe(0)
    submitForm()
    win.zaturnoMarketing.confirmar('contato')
    await flush()
    expect(captures()).toHaveLength(1)
    expect(captures()[0]).toMatchObject({ campos: { nome: 'Maria', celular: '(45) 99988-7766' }, atribuicao: null })
  })

  it('autorizado, guarda os parâmetros e só o caminho da página, sem os demais parâmetros', async () => {
    await load([GRANT])
    const stored = localStorage.getItem(STORE)!
    expect(JSON.parse(stored).v[0].d).toMatchObject({ pagina: '/oferta', utm: { source: 'google', campaign: 'Verao', id: 'AbC' }, cliques: { gclid: 'Clique1' } })
    expect(stored).not.toContain('maria@exemplo.com')
  })

  it('navegação interna mantém a origem, recarregar não duplica e campanha nova entra no histórico', async () => {
    await load([GRANT])
    history.pushState(null, '', '/contato')
    await flush()
    history.pushState(null, '', '/oferta?utm_source=google&utm_campaign=Verao&utm_id=AbC&gclid=Clique1')
    await flush()
    expect(win.zaturnoMarketing.atribuicao()!.visitas).toHaveLength(1)
    history.pushState(null, '', '/oferta?utm_campaign=Outono')
    await flush()
    expect(win.zaturnoMarketing.atribuicao()!.visitas.map((item) => (item.utm as { campaign: string }).campaign)).toEqual(['Verao', 'Outono'])
  })

  it('revogar apaga a origem e avisa o CRM; marketing desligado não guarda', async () => {
    await load([GRANT])
    win.zaturnoMarketing.push(['revogar'])
    await flush()
    expect(localStorage.getItem(STORE)).toBeNull()
    expect(requests.find((item) => item.path === '/consentimento/revogar')?.body).toEqual({ comprovante: 'comprovante-1' })
    config.coleta = false
    await load([GRANT])
    expect(localStorage.getItem(STORE)).toBeNull()
  })

  it('origem vencida ou revogada no CRM é apagada', async () => {
    const store = (exp: number) => localStorage.setItem(STORE, JSON.stringify({ c: 'comprovante-1', m: 'm1', em: 1, exp, k: '', share: false, v: [] }))
    store(Date.now() - 1000)
    await load()
    expect(localStorage.getItem(STORE)).toBeNull()
    store(Date.now() + 100_000)
    config.manifestacaoRevogada = true
    await load()
    expect(localStorage.getItem(STORE)).toBeNull()
  })
})

describe('formulários', () => {
  it('submeter não confirma, não impede o envio original e nunca lê senha nem campo não mapeado', async () => {
    await load()
    expect(submitForm().defaultPrevented).toBe(false)
    await flush()
    expect(captures()).toHaveLength(0)
    const guarded = JSON.stringify(sessionStorage)
    expect(guarded).not.toContain('senha123')
    expect(guarded).not.toContain('4111')
  })

  it('confirmação repetida envia uma vez; retentativa após falha mantém o identificador', async () => {
    captureStatus = 500
    await load()
    submitForm()
    win.zaturnoMarketing.confirmar('contato')
    win.zaturnoMarketing.confirmar('contato')
    await flush()
    expect(captures()).toHaveLength(1)
    captureStatus = 202
    await load()
    expect(captures()).toHaveLength(2)
    expect(captures()[1]!.submissaoId).toBe(captures()[0]!.submissaoId)
    await load()
    expect(captures()).toHaveLength(2)
  })

  it('página de confirmação só vale depois de um envio', async () => {
    config.formularios = [form({ confirmacao: 'pagina_sucesso', confirmacaoValor: '/obrigado' })]
    visit('/obrigado')
    await load()
    expect(captures()).toHaveLength(0)
    submitForm()
    history.pushState(null, '', '/obrigado/')
    await flush()
    expect(captures()).toHaveLength(1)
  })

  it('evento do GTM confirma e o dataLayer continua funcionando', async () => {
    config.formularios = [form({ confirmacao: 'gtm', confirmacaoValor: 'lead_enviado' })]
    await load()
    submitForm()
    const layer = win.dataLayer as unknown as unknown[]
    expect(layer.push({ event: 'outro' })).toBe(1)
    await flush()
    expect(captures()).toHaveLength(0)
    layer.push({ event: 'lead_enviado' })
    await flush()
    expect(captures()).toHaveLength(1)
  })

  it('formulário pela API: preenche os campos ocultos e não envia pelo navegador', async () => {
    config.formularios = [form({ confirmacao: 'api' })]
    await load([GRANT])
    submitForm()
    win.zaturnoMarketing.confirmar('contato')
    await flush()
    const value = (name: string) => document.querySelector<HTMLInputElement>(`input[name="${name}"]`)!.value
    expect(value('zaturno_submissao')).toMatch(/^[\w-]{16,64}$/)
    expect(JSON.parse(value('zaturno_atribuicao')).comprovante).toBe('comprovante-1')
    expect(captures()).toHaveLength(0)
  })

  it('CRM fora do ar ou armazenamento bloqueado não gera erro no site', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('rede') }))
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('bloqueado') })
    await load([GRANT])
    expect(() => submitForm()).not.toThrow()
    expect(() => win.zaturnoMarketing.confirmar('contato')).not.toThrow()
    await flush()
  })
})
