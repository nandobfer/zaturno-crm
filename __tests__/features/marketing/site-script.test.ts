/** @vitest-environment happy-dom */

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { pixelSnippet } from '@/features/marketing/sites/utils/snippets'

/** Script público dos sites (ZC-94), executado como o navegador executa. */
const SOURCE = readFileSync(join(process.cwd(), 'public/marketing/v1.js'), 'utf8')
const API = 'https://crm.test/api/entrada/v1/acme/marketing/sites/site-publico'
const STORE = 'zaturno:origem:site-publico'
const GRANT = ['consentimento', { atribuicao: true, textos: { atribuicao: 1 }, referencia: 'cmp-1' }]

type Win = Window & Record<string, unknown> & { zaturnoMarketing: { push: (command: unknown) => void; atribuicao: () => { visitas: Array<Record<string, never>> } | null; confirmar: (id: string, data?: unknown) => void; envio: (id: string, options?: { pixel: unknown }) => string; pixelLiberado: (id: string, callback: (pair: { id: string; evento: string } | null) => void) => void; transferir: (url: string) => string } }
const win = window as unknown as Win
const requests: Array<{ path: string; body: Record<string, never> | null }> = []
let config: Record<string, unknown>
let captureStatus = 202
let granted = { atribuicao: true, compartilhamento: false }
let incoming: unknown = null
let closed = false
let captureUnauthorized = 0
let configDown = false
let native: { push: typeof history.pushState; replace: typeof history.replaceState }
let listeners: Array<[string, EventListenerOrEventListenerObject, unknown]> = []

const form = (extra: object = {}) => ({ id: 'contato', seletor: '', confirmacao: 'evento', confirmacaoValor: '', mapeamento: { nome: 'nome', celular: 'fone', telefone: '', email: '', cargo: 'segredo' }, ...extra })
const flush = () => new Promise((resolve) => setTimeout(resolve, 15))
const captures = () => requests.filter((item) => item.path.endsWith('/captura')).map((item) => item.body!)
const visit = (url: string) => native.replace.call(history, null, '', url)

/** Página nova: os ouvintes da anterior não sobrevivem. */
function leavePage() {
  for (const [type, listener, options] of listeners) document.removeEventListener(type, listener, options as never)
  listeners = []
}

async function load(queue: unknown[] = []) {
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
const submitForm = () => {
  const event = new Event('submit', { bubbles: true, cancelable: true })
  document.querySelector('form')!.dispatchEvent(event)
  return event
}

beforeEach(() => {
  requests.length = 0
  captureStatus = 202
  granted = { atribuicao: true, compartilhamento: false }
  incoming = null
  closed = false
  captureUnauthorized = 0
  configDown = false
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
  config = { ativo: true, coleta: true, compartilhamento: false, destinos: ['https://contato.acme.com.br'], sessao: 'sessao', textos: { atribuicao: 1, compartilhamento: null }, armazenamentoDias: 90, manifestacaoRevogada: false, formularios: [form()] }
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const path = String(url).replace(API, '')
    requests.push({ path, body: init?.body ? JSON.parse(String(init.body)) : null })
    const reply = (status: number, data: unknown) => ({ ok: status < 400, status, json: async () => ({ success: true, data }) })
    if (path.startsWith('/config') && configDown) throw new Error('fora do ar')
    if (path.startsWith('/config')) return reply(200, { ...config, agora: new Date().toISOString() })
    if (path === '/consentimento') return reply(200, { comprovante: 'comprovante-1', manifestacaoId: 'm1', manifestadaEm: new Date(Date.now() - 5).toISOString(), finalidades: granted })
    if (path === '/transferencia/resgatar') return reply(200, { origem: incoming, encerrada: closed || Boolean(incoming) })
    if (path.endsWith('/captura') && captureUnauthorized-- > 0) return reply(401, null)
    return reply(path.endsWith('/captura') ? captureStatus : 202, { recebido: true, complemento: 'recibo-1' })
  }))
  visit('/oferta?utm_source=google&utm_campaign=Verao&utm_id=AbC&gclid=Clique1&email=maria@exemplo.com#topo')
})
afterEach(() => {
  leavePage()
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

  it('autorização antiga não basta: sem a escolha desta página nada é lido, nem vai ao campo oculto', async () => {
    config.formularios = [form({ confirmacao: 'api' })]
    await load([GRANT])
    const before = localStorage.getItem(STORE)
    const hidden = () => document.querySelector<HTMLInputElement>('input[name="zaturno_atribuicao"]')!.value
    expect(hidden()).toContain('comprovante-1')
    visit('/oferta?utm_campaign=Nova')
    await load()
    expect([win.zaturnoMarketing.atribuicao(), hidden(), localStorage.getItem(STORE)]).toEqual([null, '', before])
    win.zaturnoMarketing.push(GRANT)
    await flush()
    expect(hidden()).toContain('Nova')
  })

  it('coleta desligada depois: a origem guardada e o campo oculto são limpos', async () => {
    config.formularios = [form({ confirmacao: 'api' })]
    await load([GRANT])
    config.coleta = false
    await load()
    expect(localStorage.getItem(STORE)).toBeNull()
    expect(document.querySelector<HTMLInputElement>('input[name="zaturno_atribuicao"]')!.value).toBe('')
  })

  it('cookies da Meta só com o compartilhamento concedido pelo CRM, não pelo pedido do site', async () => {
    vi.spyOn(document, 'cookie', 'get').mockReturnValue('_fbc=fb.1.x; _fbp=fb.1.y')
    const both = ['consentimento', { atribuicao: true, compartilhamento: true, textos: { atribuicao: 1, compartilhamento: 1 }, referencia: 'cmp-1' }]
    await load([both])
    expect(localStorage.getItem(STORE)).not.toContain('fb.1')
    localStorage.clear()
    config.compartilhamento = true
    await load([both])
    expect(localStorage.getItem(STORE)).not.toContain('fb.1')
    localStorage.clear()
    granted = { atribuicao: true, compartilhamento: true }
    await load([both])
    expect(localStorage.getItem(STORE)).toContain('fb.1.x')
  })

  it('compartilhamento retirado na mesma aba: os cookies da Meta saem do navegador, do campo oculto e das próximas visitas', async () => {
    vi.spyOn(document, 'cookie', 'get').mockReturnValue('_fbc=fb.1.x; _fbp=fb.1.y')
    config = { ...config, compartilhamento: true, formularios: [form({ confirmacao: 'api' }), form({ id: 'outro' })] }
    granted = { atribuicao: true, compartilhamento: true }
    const both = ['consentimento', { atribuicao: true, compartilhamento: true, textos: { atribuicao: 1, compartilhamento: 1 }, referencia: 'cmp-1' }]
    const everything = () => JSON.stringify(localStorage) + JSON.stringify(sessionStorage) + document.querySelector<HTMLInputElement>('input[name="zaturno_atribuicao"]')!.value
    await load([both])
    expect(everything()).toContain('fb.1.x')
    // A sessão vence e o script renova a configuração, já sem o compartilhamento.
    config.compartilhamento = false
    captureUnauthorized = 1
    win.zaturnoMarketing.confirmar('outro', { campos: { nome: 'Maria' } })
    await flush()
    expect(requests.filter((item) => item.path.startsWith('/config')).map((item) => item.path.includes('renovacao=1'))).toEqual([false, true])
    expect(captures()).toHaveLength(2)
    expect(JSON.stringify(captures()[1])).not.toContain('fb.1')
    history.pushState(null, '', '/oferta?utm_campaign=Outono')
    await flush()
    expect(everything()).toContain('Outono')
    expect(everything()).not.toContain('fb.1')
  })

  it('visitante reduz a escolha: os cookies da Meta saem antes de qualquer resposta do CRM', async () => {
    vi.spyOn(document, 'cookie', 'get').mockReturnValue('_fbc=fb.1.x')
    config.compartilhamento = true
    granted = { atribuicao: true, compartilhamento: true }
    await load([['consentimento', { atribuicao: true, compartilhamento: true, textos: { atribuicao: 1, compartilhamento: 1 } }]])
    expect(localStorage.getItem(STORE)).toContain('fb.1.x')
    win.zaturnoMarketing.push(GRANT)
    expect(JSON.stringify([localStorage.getItem(STORE), win.zaturnoMarketing.atribuicao()])).not.toContain('fb.1')
  })

  describe('sinais da conversão (ZC-99)', () => {
    const FBP = 'fb.1.1700000000000.123'
    const both = ['consentimento', { atribuicao: true, compartilhamento: true, textos: { atribuicao: 1, compartilhamento: 1 } }]
    type Pack = { sinais?: Record<string, unknown> }
    const share = () => {
      vi.spyOn(document, 'cookie', 'get').mockReturnValue(`_fbp=${FBP}`)
      config.compartilhamento = true
      granted = { atribuicao: true, compartilhamento: true }
    }
    const PIXEL = { id: '77777', evento: 'Lead' }
    const sent = async (options?: { pixel: unknown }) => {
      await new Promise((resolve) => setTimeout(resolve, 5))
      submitForm()
      const submissaoId = win.zaturnoMarketing.envio('contato', options)
      win.zaturnoMarketing.confirmar('contato', { submissaoId })
      await flush()
      return captures().at(-1)! as unknown as { submissaoId: string; atribuicao: Pack | null }
    }

    it('acompanham o envio, com a página sem parâmetros; a chave comum só vale com o Pixel e o evento declarados', async () => {
      share()
      await load([both])
      const plain = await sent()
      expect(plain.atribuicao!.sinais).toMatchObject({ pagina: `${location.origin}/oferta`, navegador: navigator.userAgent, fbp: FBP, pixel: null })
      document.querySelector<HTMLInputElement>('input[name="fone"]')!.value = '(45) 99911-2233'
      const shared = await sent({ pixel: PIXEL })
      expect(shared.submissaoId).not.toBe(plain.submissaoId)
      expect(shared.atribuicao!.sinais).toMatchObject({ pixel: PIXEL })
      document.querySelector<HTMLInputElement>('input[name="fone"]')!.value = '(45) 99911-2244'
      expect((await sent({ pixel: true })).atribuicao!.sinais).toMatchObject({ pixel: null })
    })

    it('sem o compartilhamento concedido, nenhum sinal sai, mesmo com o Pixel', async () => {
      share()
      granted = { atribuicao: true, compartilhamento: false }
      await load([both])
      expect((await sent({ pixel: PIXEL })).atribuicao!.sinais).toBeUndefined()
    })

    it('na modalidade API, o campo oculto leva a chave comum ao servidor do site', async () => {
      share()
      config.formularios = [form({ confirmacao: 'api' })]
      await load([both])
      await new Promise((resolve) => setTimeout(resolve, 5))
      submitForm()
      const id = win.zaturnoMarketing.envio('contato', { pixel: PIXEL })
      const value = (name: string) => document.querySelector<HTMLInputElement>(`input[name="${name}"]`)!.value
      expect(value('zaturno_submissao')).toBe(id)
      // Quem confirma é o servidor do site: o horário do clique não vai como o do aceite.
      expect((JSON.parse(value('zaturno_atribuicao')) as Pack).sinais).toMatchObject({ pixel: PIXEL, em: null })
    })

    it('o horário é o da confirmação do site, e a retentativa o mantém', async () => {
      share()
      await load([both])
      await new Promise((resolve) => setTimeout(resolve, 5))
      submitForm()
      await new Promise((resolve) => setTimeout(resolve, 60))
      captureStatus = 500
      const accepted = Date.now()
      win.zaturnoMarketing.confirmar('contato')
      await flush()
      const at = () => (captures().at(-1)! as unknown as { atribuicao: { sinais: { em: string } } }).atribuicao.sinais.em
      const first = at()
      expect(Math.abs(Date.parse(first) - accepted)).toBeLessThan(40)
      captureStatus = 202
      await new Promise((resolve) => setTimeout(resolve, 60))
      await load([both])
      expect(captures()).toHaveLength(2)
      expect(at()).toBe(first)
    })

    describe('código do Pixel copiado da instalação', () => {
      const context = { form: { identificador: 'contato' } } as never
      /** Roda o trecho como o site o usa: a primeira parte no envio, a segunda depois do aceite. */
      const run = async (evento: string, between: () => void = () => undefined) => {
        const fbq = vi.fn()
        win.fbq = fbq
        const code = pixelSnippet(context, { pixelId: '77777', evento })
        const cut = code.indexOf('// Depois')
        await new Promise((resolve) => setTimeout(resolve, 5))
        submitForm()
        const envio = new Function(`${code.slice(0, cut)}return envio`)() as string
        between()
        new Function('envio', code.slice(cut))(envio)
        win.zaturnoMarketing.confirmar('contato', { submissaoId: envio })
        await flush()
        await flush()
        delete win.fbq
        return { envio, fbq }
      }

      it.each([['Lead', 'trackSingle'], ['Search', 'trackSingle'], ['OrcamentoPedido', 'trackSingleCustom']])('%s sai por %s, no Pixel do vínculo e com o identificador do envio', async (evento, method) => {
        share()
        await load([both])
        const { envio, fbq } = await run(evento)
        expect(fbq.mock.calls).toEqual([[method, '77777', evento, {}, { eventID: envio }]])
        expect((captures()[0] as unknown as { submissaoId: string; atribuicao: Pack })).toMatchObject({ submissaoId: envio, atribuicao: { sinais: { pixel: { id: '77777', evento } } } })
      })

      it.each<[string, unknown[], () => void]>([
        ['sem escolha', [], () => undefined],
        ['compartilhamento recusado', [GRANT], () => undefined],
        ['revogado entre o envio e o aceite', [both], () => win.zaturnoMarketing.push(['revogar'])],
        ['revogado no CRM com a página aberta', [both], () => { config.manifestacaoRevogada = true }],
        ['só o compartilhamento retirado na ficha com a página aberta', [both], () => { config.compartilhamentoRevogado = true }],
        ['compartilhamento desligado na empresa com a página aberta', [both], () => { config.compartilhamento = false }],
        ['CRM sem resposta', [both], () => { configDown = true }],
        ['reduzido entre o envio e o aceite', [both], () => win.zaturnoMarketing.push(GRANT)],
      ])('%s: o Pixel não dispara e o contato chega ao CRM', async (_caso, queue, between) => {
        share()
        if (queue[0] === GRANT) granted = { atribuicao: true, compartilhamento: false }
        await load(queue)
        const { fbq } = await run('Lead', between)
        expect(fbq).not.toHaveBeenCalled()
        expect(captures()).toHaveLength(1)
        expect(captures()[0]).toMatchObject({ campos: { nome: 'Maria' } })
      })

      it('compartilhamento retirado na ficha: a origem fica, os sinais da Meta saem, e repetir a escolha não os traz de volta', async () => {
        share()
        await load([both])
        config.compartilhamentoRevogado = true
        await run('Lead')
        expect(JSON.parse(localStorage.getItem(STORE)!)).toMatchObject({ m: expect.any(String), share: false })
        win.zaturnoMarketing.push(both)
        await flush()
        expect(JSON.parse(localStorage.getItem(STORE)!)).toMatchObject({ share: false })
      })

      it('revogado enquanto o CRM responde: não dispara', async () => {
        share()
        await load([both])
        const { fbq } = await run('Lead', () => queueMicrotask(() => win.zaturnoMarketing.push(['revogar'])))
        expect(fbq).not.toHaveBeenCalled()
      })
    })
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

  it('envios sobrepostos: a confirmação fora de ordem manda só a tentativa aceita', async () => {
    await load()
    const phone = document.querySelector<HTMLInputElement>('input[name="fone"]')!
    submitForm()
    const first = win.zaturnoMarketing.envio('contato')
    phone.value = '(45) 99911-2233'
    submitForm()
    const second = win.zaturnoMarketing.envio('contato')
    expect(second).not.toBe(first)
    // Sem dizer qual foi aceita, nenhuma vai no lugar da outra.
    win.zaturnoMarketing.confirmar('contato')
    await flush()
    expect(captures()).toHaveLength(0)
    expect(requests.map((item) => item.body)).toContainEqual({ sessao: 'sessao', problemas: ['confirmacao_ambigua'], formulario: 'contato' })
    win.zaturnoMarketing.confirmar('contato', { submissaoId: first })
    win.zaturnoMarketing.confirmar('contato', { submissaoId: first })
    await flush()
    expect(captures()).toHaveLength(1)
    expect(captures()[0]).toMatchObject({ submissaoId: first, campos: { celular: '(45) 99988-7766' } })
    await load()
    expect(captures()).toHaveLength(1)
  })

  describe('página de sucesso', () => {
    const phone = () => document.querySelector<HTMLInputElement>('input[name="fone"]')!
    beforeEach(() => {
      config.formularios = [form({ confirmacao: 'pagina_sucesso', confirmacaoValor: '/obrigado' })]
    })

    it('escolha ainda ausente: o contato segue sem origem; concedida, a origem entra no mesmo envio, sem visitas posteriores', async () => {
      await load([GRANT])
      submitForm()
      visit('/obrigado?utm_campaign=Depois')
      await load()
      expect(captures()).toHaveLength(1)
      expect(captures()[0]).toMatchObject({ campos: { nome: 'Maria' }, atribuicao: null })
      await load([GRANT])
      expect(captures()).toHaveLength(2)
      expect(captures()[1]).toMatchObject({ submissaoId: captures()[0]!.submissaoId, complemento: 'recibo-1', atribuicao: { comprovante: 'comprovante-1', visitas: [{ utm: { campaign: 'Verao' } }] } })
      expect(captures()[1]).not.toHaveProperty('campos')
      expect((captures()[1]!.atribuicao as { visitas: unknown[] }).visitas).toHaveLength(1)
      await load([GRANT])
      expect(captures()).toHaveLength(2)
    })

    it('escolha negada: só o contato, e autorizar depois não recupera a origem', async () => {
      await load([GRANT])
      submitForm()
      visit('/obrigado')
      await load([['consentimento', { atribuicao: false }]])
      win.zaturnoMarketing.push(GRANT)
      await flush()
      expect(captures().map((item) => item.atribuicao)).toEqual([null])
      expect(sessionStorage.length).toBe(0)
    })

    it('envio aceito sem escolha: os dados da pessoa saem da aba na hora, e o recibo sai no prazo', async () => {
      await load([GRANT])
      submitForm()
      expect(JSON.stringify(sessionStorage)).toContain('99988-7766')
      visit('/obrigado')
      vi.useFakeTimers()
      try {
        const opened = load()
        await vi.advanceTimersByTimeAsync(20)
        await opened
        expect(captures()).toHaveLength(1)
        expect(JSON.stringify(sessionStorage)).toContain('recibo-1')
        expect(JSON.stringify(sessionStorage)).not.toMatch(/Maria|99988/)
        await vi.advanceTimersByTimeAsync(30 * 60_000)
        expect(sessionStorage.length).toBe(0)
      } finally {
        vi.useRealTimers()
      }
    })

    it('tentativa sem confirmação: sai da aba no prazo, com a página aberta ou ao recarregar sem o CRM', async () => {
      vi.useFakeTimers()
      try {
        const opened = load()
        await vi.advanceTimersByTimeAsync(20)
        await opened
        submitForm()
        const stored = { ...sessionStorage }
        expect(JSON.stringify(stored)).toContain('Maria')
        await vi.advanceTimersByTimeAsync(30 * 60_000)
        expect(sessionStorage.length).toBe(0)
        for (const [key, value] of Object.entries(stored)) sessionStorage.setItem(key, String(value))
      } finally {
        vi.useRealTimers()
      }
      const [key] = Object.keys(sessionStorage)
      const all = JSON.parse(sessionStorage.getItem(key!)!) as Record<string, { t: number }>
      for (const item of Object.values(all)) item.t = Date.now() - 31 * 60_000
      sessionStorage.setItem(key!, JSON.stringify(all))
      vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('rede') }))
      await load()
      expect(sessionStorage.length).toBe(0)
    })

    it('autorização vencida entre o envio e a página: a origem não segue', async () => {
      await load([GRANT])
      submitForm()
      localStorage.setItem(STORE, JSON.stringify({ ...JSON.parse(localStorage.getItem(STORE)!), exp: Date.now() - 1 }))
      visit('/obrigado')
      await load([GRANT])
      expect(captures().every((item) => !(item.atribuicao as { visitas: unknown[] } | null)?.visitas.length)).toBe(true)
    })

    it('duas tentativas: sem o identificador nada é enviado nem apagado; com ele, só a aceita', async () => {
      await load()
      submitForm()
      const first = win.zaturnoMarketing.envio('contato')
      phone().value = '(45) 99911-2233'
      submitForm()
      history.pushState(null, '', '/obrigado')
      await flush()
      expect(captures()).toHaveLength(0)
      expect(requests.map((item) => item.body)).toContainEqual({ sessao: 'sessao', problemas: ['confirmacao_ambigua'], formulario: 'contato' })
      history.pushState(null, '', `/obrigado?zt_envio=${first}`)
      await flush()
      expect(captures()).toHaveLength(1)
      expect(captures()[0]).toMatchObject({ submissaoId: first, campos: { celular: '(45) 99988-7766' } })
      // Recarregar não confirma a outra tentativa.
      await load()
      expect(captures()).toHaveLength(1)
    })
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

describe('travessia entre endereços do mesmo site', () => {
  const click = (href: string) => {
    const link = document.createElement('a')
    link.setAttribute('href', href)
    document.body.appendChild(link)
    let followed = ''
    link.addEventListener('click', (event) => {
      followed = link.href
      event.preventDefault()
    })
    link.click()
    return { link, followed }
  }
  const pack = { comprovante: 'comprovante-www', manifestacaoId: 'm-www', manifestadaEm: new Date(Date.now() - 60_000).toISOString(), expiraEm: new Date(Date.now() + 86_400_000).toISOString(), textos: { atribuicao: 1 }, visitas: [{ id: 'visita-www', em: new Date(Date.now() - 30_000).toISOString(), utm: { campaign: 'Verao' }, cliques: { gclid: 'Clique1' } }] }
  const CODE = 'a'.repeat(48)
  const redeems = () => requests.filter((item) => item.path === '/transferencia/resgatar' && !item.body!.aplicada)

  it('o link ao outro endereço leva só um código, e o link da página não muda', async () => {
    await load([GRANT])
    const { link, followed } = click('https://contato.acme.com.br/fale?x=1#form')
    await flush()
    expect(followed).toMatch(/^https:\/\/contato\.acme\.com\.br\/fale\?x=1&zt_origem=[a-f0-9]{48}#form$/)
    expect(link.getAttribute('href')).toBe('https://contato.acme.com.br/fale?x=1#form')
    const body = requests.find((item) => item.path === '/transferencia')!.body!
    expect(followed).toContain(body.codigo)
    expect(body).toMatchObject({ destino: 'https://contato.acme.com.br', atribuicao: { comprovante: 'comprovante-1' } })
  })

  it('terceiros e visitante sem autorização não recebem código', async () => {
    await load([GRANT])
    expect(click('https://outro.com.br/').followed).toBe('https://outro.com.br/')
    await load()
    expect(click('https://contato.acme.com.br/').followed).toBe('https://contato.acme.com.br/')
    expect(requests.some((item) => item.path === '/transferencia')).toBe(false)
  })

  it('no destino, o código sai da URL e a origem só entra depois da autorização; o envio leva a campanha', async () => {
    incoming = pack
    visit(`/fale?x=1&zt_origem=${CODE}#form`)
    await load()
    expect(location.search + location.hash).toBe('?x=1#form')
    expect(requests.some((item) => item.path === '/transferencia/resgatar')).toBe(false)
    // O aviso de cookies pode informar a escolha mais de uma vez.
    win.zaturnoMarketing.push(GRANT, GRANT)
    await flush()
    submitForm()
    win.zaturnoMarketing.confirmar('contato')
    await flush()
    expect(captures()[0]).toMatchObject({ atribuicao: { comprovante: 'comprovante-www', visitas: [{ id: 'visita-www', utm: { campaign: 'Verao' } }] } })
    expect(redeems()).toHaveLength(1)
  })

  it('com origem própria no destino, junta as visitas e a revogação alcança os dois comprovantes', async () => {
    await load([GRANT])
    incoming = pack
    visit(`/fale?zt_origem=${CODE}`)
    await load([GRANT])
    expect(win.zaturnoMarketing.atribuicao()).toMatchObject({ comprovante: 'comprovante-www', visitas: [{ id: 'visita-www' }, { utm: { campaign: 'Verao' } }] })
    win.zaturnoMarketing.push(['revogar'])
    await flush()
    expect(requests.filter((item) => item.path === '/consentimento/revogar').map((item) => item.body!.comprovante).sort()).toEqual(['comprovante-1', 'comprovante-www'])
  })

  it('destino aberto antes de a gravação terminar: continua buscando até ela existir, e completa o envio já feito', async () => {
    visit(`/fale?zt_origem=${CODE}`)
    vi.useFakeTimers()
    try {
      const opened = load([GRANT])
      await vi.advanceTimersByTimeAsync(20)
      await opened
      expect(redeems()[0]!.body).toMatchObject({ codigo: CODE, comprovante: 'comprovante-1' })
      submitForm()
      win.zaturnoMarketing.confirmar('contato')
      await vi.advanceTimersByTimeAsync(60_000)
      expect(captures()).toHaveLength(1)
      expect(captures()[0]!.atribuicao).toBeNull()
      incoming = pack
      await vi.advanceTimersByTimeAsync(16_000)
    } finally {
      vi.useRealTimers()
    }
    expect(captures()).toHaveLength(2)
    expect(captures()[1]).toMatchObject({ submissaoId: captures()[0]!.submissaoId, atribuicao: { visitas: [{ id: 'visita-www' }] } })
  })

  it('a busca segue na página seguinte da aba e para quando o CRM encerra', async () => {
    visit(`/fale?zt_origem=${CODE}`)
    await load([GRANT])
    visit('/formulario')
    closed = true
    await load([GRANT])
    expect(redeems().map((item) => item.body!.codigo)).toEqual([CODE, CODE])
    await load([GRANT])
    expect(redeems()).toHaveLength(2)
  })

  it('página trocada com o resgate em trânsito: a seguinte recupera a origem e só então encerra o código', async () => {
    const base = fetch
    let owner: unknown = null
    let calls = 0
    // Como o CRM: preso à primeira autorização, que pode repetir até confirmar.
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      if (String(url).endsWith('/resgatar')) {
        const body = JSON.parse(String(init!.body))
        owner ??= body.comprovante
        incoming = body.comprovante === owner && !body.aplicada ? pack : null
        // A primeira resposta nunca chega: a página que pediu já fechou.
        if (++calls === 1) return new Promise(() => {})
      }
      return base(url, init)
    }))
    visit(`/fale?zt_origem=${CODE}`)
    await load([GRANT])
    expect(calls).toBe(1)
    visit('/formulario')
    await load([GRANT])
    submitForm()
    win.zaturnoMarketing.confirmar('contato')
    await flush()
    expect(captures()[0]).toMatchObject({ atribuicao: { visitas: [{ id: 'visita-www' }] } })
    expect(requests.filter((item) => item.body?.aplicada).map((item) => item.body)).toEqual([{ sessao: 'sessao', codigo: CODE, comprovante: 'comprovante-1', aplicada: true }])
  })

  it('depois de uma travessia, a seguinte ainda usa o comprovante emitido neste endereço', async () => {
    incoming = pack
    visit(`/fale?zt_origem=${CODE}`)
    await load([GRANT])
    expect(win.zaturnoMarketing.atribuicao()).toMatchObject({ comprovante: 'comprovante-www' })
    visit(`/fale?zt_origem=${'b'.repeat(48)}`)
    await load([GRANT])
    expect(redeems().map((item) => item.body!.comprovante)).toEqual(['comprovante-1', 'comprovante-1'])
  })

  it('revogar e autorizar de novo na mesma página não traz a origem anterior de volta', async () => {
    incoming = pack
    visit(`/fale?zt_origem=${CODE}`)
    await load([GRANT])
    expect(win.zaturnoMarketing.atribuicao()!.visitas).toHaveLength(1)
    win.zaturnoMarketing.push(['revogar'])
    win.zaturnoMarketing.push(GRANT)
    await flush()
    expect(win.zaturnoMarketing.atribuicao()).toEqual({ comprovante: 'comprovante-1', visitas: [] })
    expect(redeems()).toHaveLength(1)
  })

  it('revogar com o resgate em trânsito: a resposta não entra e o comprovante recebido também é revogado', async () => {
    visit(`/fale?zt_origem=${CODE}`)
    const reply = fetch
    let release = () => {}
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      if (String(url).endsWith('/resgatar')) await new Promise<void>((resolve) => { release = resolve })
      return reply(url, init)
    }))
    await load([GRANT])
    incoming = pack
    win.zaturnoMarketing.push(['revogar'])
    win.zaturnoMarketing.push(GRANT)
    await flush()
    release()
    await flush()
    expect(win.zaturnoMarketing.atribuicao()!.visitas).toEqual([])
    expect(requests.filter((item) => item.path === '/consentimento/revogar').map((item) => item.body!.comprovante)).toContain('comprovante-www')
  })
})
