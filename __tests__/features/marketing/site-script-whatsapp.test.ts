/** @vitest-environment happy-dom */

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/** Referência do WhatsApp no script dos sites (ZC-97), executado como o navegador executa. */
const SOURCE = readFileSync(join(process.cwd(), 'public/marketing/v1.js'), 'utf8')
const API = 'https://crm.test/api/entrada/v1/acme/marketing/sites/site-publico'
const GRANT = ['consentimento', { atribuicao: true, textos: { atribuicao: 1 }, referencia: 'cmp-1' }]
const CODE = 'A7K2M9PX4Q'
const PHONE = '5545999887766'

type Win = Window & Record<string, unknown> & { zaturnoMarketing: { push: (command: unknown) => void; whatsapp: (id: string, url: string) => string } }
const win = window as unknown as Win
const requests: Array<{ path: string; body: Record<string, unknown> | null }> = []
let config: Record<string, unknown>
let reference: { status: number; code: string | null; wait?: Promise<void> }
const observers: MutationObserver[] = []
const NativeObserver = MutationObserver
let incoming: Record<string, unknown> | null
let native: { push: typeof history.pushState; replace: typeof history.replaceState }
let listeners: Array<[string, EventListenerOrEventListenerObject, unknown]> = []

const flush = (ms = 20) => new Promise((resolve) => setTimeout(resolve, ms))
const issued = () => requests.filter((item) => item.path === '/whatsapp/referencias')
const link = () => document.querySelector('a')!
const textOf = (url: string) => new URL(url).searchParams.get('text')
const page = (href: string, attribute = 'data-zaturno-whatsapp="orcamento"') => { document.body.innerHTML = `<a ${attribute} target="_blank" href="${href}"><span>WhatsApp</span></a>` }
/** O script age na captura; o clique é interrompido logo depois, no próprio elemento, e o teste nunca abre o WhatsApp de verdade. */
function click() {
  let defaultPrevented = false
  const stop = (event: Event) => {
    defaultPrevented = event.defaultPrevented
    event.preventDefault()
  }
  const target = link().querySelector('span')!
  target.addEventListener('click', stop, { once: true })
  target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
  return { defaultPrevented }
}
function leavePage() {
  for (const [type, listener, options] of listeners) document.removeEventListener(type, listener, options as never)
  listeners = []
  for (const observer of observers.splice(0)) observer.disconnect()
}
async function load(queue: unknown[] = [GRANT]) {
  leavePage()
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

beforeEach(() => {
  requests.length = 0
  incoming = null
  reference = { status: 200, code: CODE }
  localStorage.clear()
  sessionStorage.clear()
  native = { push: history.pushState, replace: history.replaceState }
  const add = document.addEventListener.bind(document)
  vi.spyOn(document, 'addEventListener').mockImplementation(((type: string, listener: EventListener, options: unknown) => {
    listeners.push([type, listener, options])
    add(type, listener, options as never)
  }) as never)
  page(`https://wa.me/${PHONE}?text=${encodeURIComponent('Quero o plano A')}`)
  config = {
    ativo: true, coleta: true, compartilhamento: false, destinos: [], sessao: 'sessao', textos: { atribuicao: 1, compartilhamento: null }, armazenamentoDias: 90, manifestacaoRevogada: false, formularios: [],
    whatsapp: [{ id: 'orcamento', seletor: '', telefone: PHONE, mensagem: 'Mensagem do cadastro', detectado: false }],
  }
  vi.stubGlobal('MutationObserver', class extends NativeObserver {
    constructor(callback: MutationCallback) {
      super(callback)
      observers.push(this)
    }
  })
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const path = String(url).replace(API, '')
    requests.push({ path, body: init?.body ? JSON.parse(String(init.body)) : null })
    const reply = (status: number, data: unknown) => ({ ok: status < 400, status, json: async () => ({ success: true, data }) })
    if (path.startsWith('/config')) return reply(200, { ...config, agora: new Date().toISOString() })
    if (path === '/consentimento') return reply(200, { comprovante: 'comprovante-1', manifestacaoId: 'm1', manifestadaEm: new Date(Date.now() - 5).toISOString(), finalidades: { atribuicao: true, compartilhamento: false } })
    if (path === '/whatsapp/referencias') {
      const { status, code, wait } = reference
      await wait
      return reply(status, { referencia: code, expiraEm: code && new Date(Date.now() + 86_400_000).toISOString() })
    }
    if (path === '/transferencia/resgatar') return reply(200, { origem: incoming, encerrada: true })
    return reply(202, { recebido: true })
  }))
  native.replace.call(history, null, '', '/oferta?utm_source=google&utm_campaign=Verao&gclid=Clique1')
})
afterEach(() => {
  leavePage()
  history.pushState = native.push
  history.replaceState = native.replace
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('botão de WhatsApp', () => {
  it('prepara a referência antes do clique e a acrescenta ao texto do site, sem impedir a navegação', async () => {
    await load()
    expect(issued()).toHaveLength(1)
    expect(issued()[0]!.body).toMatchObject({ sessao: 'sessao', botao: 'orcamento', atribuicao: { comprovante: 'comprovante-1', visitas: [{ utm: { campaign: 'Verao' } }] } })
    const event = click()
    expect(event.defaultPrevented).toBe(false)
    expect(textOf(link().href)).toBe(`Quero o plano A\n\nRef: ZT-${CODE}`)
    expect(link().href).toContain(`https://wa.me/${PHONE}?`)
    click()
    expect(textOf(link().href)!.split('Ref:')).toHaveLength(2)
  })

  it('link sem texto usa a mensagem do cadastro e mantém os demais parâmetros', async () => {
    page(`https://api.whatsapp.com/send?phone=${PHONE}&type=phone_number`)
    await load()
    click()
    expect(textOf(link().href)).toBe(`Mensagem do cadastro\n\nRef: ZT-${CODE}`)
    expect(link().href).toContain(`phone=${PHONE}&type=phone_number&text=`)
  })

  it.each([
    ['sem autorização', () => load([])],
    ['sem campanha', () => { native.replace.call(history, null, '', '/'); return load() }],
    ['com o CRM fora do ar', () => { reference = { status: 500, code: null }; return load() }],
    ['com o botão recusado', () => { reference.code = null; return load() }],
    ['com o botão pausado', () => { config.whatsapp = []; return load() }],
  ])('%s, o link segue como o site escreveu', async (_caso, run) => {
    const before = link().href
    await run()
    expect(click().defaultPrevented).toBe(false)
    expect(link().href).toBe(before)
  })

  it('número diferente do cadastro: não altera o link e avisa o problema', async () => {
    page('https://wa.me/5511988887777')
    await load()
    click()
    await flush()
    expect(link().href).toBe('https://wa.me/5511988887777')
    expect(requests.find((item) => (item.body?.problemas as string[] | undefined)?.includes('whatsapp_outro_numero'))).toBeTruthy()
  })

  it('o mesmo celular sem o nono dígito é reconhecido', async () => {
    page('https://wa.me/554599887766')
    await load()
    click()
    expect(textOf(link().href)).toContain(`Ref: ZT-${CODE}`)
  })

  it('recarregar reaproveita a referência; campanha nova pede outra', async () => {
    await load()
    await load()
    expect(issued()).toHaveLength(1)
    history.pushState(null, '', '/oferta?utm_campaign=Outono')
    await flush()
    expect(issued()).toHaveLength(2)
    expect(issued()[1]!.body!.solicitacao).not.toBe(issued()[0]!.body!.solicitacao)
  })

  it('falha repetida em outra página mantém a mesma solicitação', async () => {
    reference = { status: 500, code: null }
    await load()
    reference = { status: 200, code: CODE }
    await load()
    expect(issued().map((item) => item.body!.solicitacao)).toEqual([issued()[0]!.body!.solicitacao, issued()[0]!.body!.solicitacao])
    click()
    expect(textOf(link().href)).toContain(`Ref: ZT-${CODE}`)
  })

  it('revogar apaga a referência guardada e o link volta a sair sem ela', async () => {
    await load()
    expect(JSON.stringify({ ...localStorage })).toContain(CODE)
    win.zaturnoMarketing.push(['revogar'])
    await flush()
    expect(JSON.stringify({ ...localStorage })).not.toContain(CODE)
    click()
    expect(textOf(link().href)).toBe('Quero o plano A')
  })

  describe('origem trazida pela versão anterior, com uma nova travessia', () => {
    const em = Date.now() - 60_000
    const exp = Date.now() + 86_400_000
    const visita = { id: 'visita-loja', em: new Date(em).toISOString(), pagina: '/', utm: { campaign: 'Loja' }, cliques: {} }
    /** Estado gravado pela ZC-94 depois de uma travessia: comprovante da loja, o daqui e a visita da loja. */
    const legacy = () => {
      localStorage.setItem('zaturno:origem:site-publico', JSON.stringify({ c: 'comprovante-loja', l: 'comprovante-1', m: 'm-loja', em, exp, k: JSON.stringify([false, { atribuicao: 1 }]), share: false, v: [{ s: '', t: em, d: visita }], o: ['comprovante-1'] }))
      native.replace.call(history, null, '', '/oferta')
    }
    /** Chega de novo da loja: mesma manifestação e mesma visita. */
    const arrive = async () => {
      reference.code = CODE
      incoming = { comprovante: 'comprovante-loja', manifestacaoId: 'm-loja', manifestadaEm: new Date(em).toISOString(), expiraEm: new Date(exp).toISOString(), textos: { atribuicao: 1 }, visitas: [visita] }
      native.replace.call(history, null, '', `/oferta?zt_origem=${'c'.repeat(48)}`)
      await load()
      await flush()
    }

    it.each([['recusada', null], ['só com parte da origem', 'B7K2M9PX4Q']])('a referência %s é pedida de novo', async (_caso, before) => {
      legacy()
      reference.code = before
      await load()
      expect(issued()).toHaveLength(1)
      expect(issued()[0]!.body).toMatchObject({ atribuicao: { comprovante: 'comprovante-loja', visitas: [{ id: 'visita-loja' }] }, outrosComprovantes: ['comprovante-1'] })
      await arrive()
      expect(issued().at(-1)!.body!.solicitacao).not.toBe(issued()[0]!.body!.solicitacao)
      click()
      expect(textOf(link().href)).toBe(`Quero o plano A\n\nRef: ZT-${CODE}`)
    })

    it.each([['nula', null], ['com código parcial', 'B7K2M9PX4Q']])('resposta atrasada %s de outra aba não troca nem apaga a referência renovada', async (_caso, late) => {
      legacy()
      let release = () => {}
      reference = { status: 200, code: late, wait: new Promise<void>((resolve) => { release = resolve }) }
      await load()
      expect(issued()).toHaveLength(1)
      // Outra aba do mesmo endereço, com o mesmo armazenamento, conclui a travessia antes da resposta.
      reference = { status: 200, code: CODE }
      await arrive()
      const renewed = localStorage.getItem('zaturno:whatsapp:site-publico')
      expect(renewed).toContain(CODE)
      release()
      await flush()
      expect(localStorage.getItem('zaturno:whatsapp:site-publico')).toBe(renewed)
      click()
      expect(textOf(link().href)).toBe(`Quero o plano A\n\nRef: ZT-${CODE}`)
    })
  })

  it('botão acrescentado depois e botão por seletor também são preparados', async () => {
    document.body.innerHTML = ''
    config.whatsapp = [{ id: 'orcamento', seletor: 'a.zap', telefone: PHONE, mensagem: '', detectado: false }]
    await load()
    expect(issued()).toHaveLength(0)
    page(`https://wa.me/${PHONE}`, 'class="zap"')
    await flush(400)
    expect(issued()).toHaveLength(1)
    expect(requests.find((item) => item.path === '/diagnostico')?.body).toMatchObject({ botoes: ['orcamento'] })
    click()
    expect(textOf(link().href)).toBe(`Ref: ZT-${CODE}`)
  })

  it('site que abre por código pede o endereço; botão desconhecido devolve o original', async () => {
    await load()
    const url = `https://wa.me/${PHONE}`
    expect(textOf(win.zaturnoMarketing.whatsapp('orcamento', url))).toContain(`Ref: ZT-${CODE}`)
    expect(win.zaturnoMarketing.whatsapp('outro', url)).toBe(url)
  })
})
