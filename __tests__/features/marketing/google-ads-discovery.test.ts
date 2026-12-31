import { beforeEach, describe, expect, it, vi } from 'vitest'
import { discover, discoverActions, findAction } from '@/features/marketing/google-ads/services/discovery'

/** Leitura das contas e ações (ZC-98), com o Google simulado no `fetch`. */

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
type Rows = Record<string, { clientes?: unknown[]; config?: object; acoes?: unknown[] }>
let rows: Rows
let roots: string[]
let logins: string[]

beforeEach(() => {
  logins = []
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (url.endsWith(':listAccessibleCustomers')) return json({ resourceNames: roots.map((id) => `customers/${id}`) })
    const id = /customers\/(\d+)\//.exec(url)![1]!
    logins.push(`${id} por ${(init!.headers as Record<string, string>)['login-customer-id']}`)
    const found = rows[id]
    if (!found) return json({ error: { status: 'PERMISSION_DENIED' } }, 403)
    const { query } = JSON.parse(String(init!.body)) as { query: string }
    if (query.includes('FROM customer_client')) return json({ results: (found.clientes ?? []).map((customerClient) => ({ customerClient })) })
    if (query.includes('FROM conversion_action')) return json({ results: (found.acoes ?? []).map((conversionAction) => ({ conversionAction })) })
    return json({ results: [{ customer: found.config ?? {} }] })
  })
})

const tracking = (owner: string, extra: object = {}) => ({ autoTaggingEnabled: true, conversionTrackingSetting: { googleAdsConversionCustomer: `customers/${owner}`, ...extra } })

describe('descoberta de contas e ações', () => {
  it('ações da gerenciadora são lidas nela, pelo caminho de acesso da conta', async () => {
    roots = ['700']
    rows = {
      700: { clientes: [{ id: '700', descriptiveName: 'Agência', manager: true }, { id: '100', descriptiveName: 'Loja' }], config: tracking('700', { acceptedCustomerDataTerms: true, enhancedConversionsForLeadsEnabled: true }), acoes: [{ id: '9', name: 'Venda', countingType: 'ONE_PER_CLICK', clickThroughLookbackWindowDays: '60' }] },
      100: { config: tracking('700') },
    }
    const { contas, acoes } = await discover('token', { contas: [], acoes: [] })
    expect(contas.find((item) => item.contaId === '100')).toMatchObject({ selecionada: true, loginId: '700', conversaoContaId: '700', termosAceitos: true, eclAtivo: true })
    expect(acoes).toMatchObject([{ acaoId: '9', contaId: '700', loginId: '700', janelaDias: 60, umaPorClique: true, primaria: false }])
    expect(logins).toContain('100 por 700')
  })

  it('uma conta sem permissão não impede as demais, e com várias a pessoa escolhe', async () => {
    roots = ['999', '100', '200']
    rows = { 100: { clientes: [{ id: '100', descriptiveName: 'Loja A' }] }, 200: { clientes: [{ id: '200', descriptiveName: 'Loja B' }] } }
    const { contas, acoes } = await discover('token', { contas: [], acoes: [] })
    expect(contas.map((item) => [item.nome, item.selecionada])).toEqual([['Loja A', false], ['Loja B', false]])
    expect(acoes).toEqual([])
  })

  it('localiza pelo ID na conta dona; de outra conta não existe, e a incompatível é recusada', async () => {
    roots = ['100']
    const serve = { status: 'ENABLED', type: 'UPLOAD_CLICKS' }
    rows = { 100: { clientes: [{ id: '100', descriptiveName: 'Loja' }], config: tracking('100'), acoes: [{ id: '9', name: 'Venda', ...serve }] } }
    const { contas, acoes } = await discover('token', { contas: [], acoes: [] })
    expect(await findAction('token', contas[0]!, '9', acoes)).toMatchObject({ _id: acoes[0]!._id, acaoId: '9', contaId: '100' })
    expect(await findAction('token', { ...contas[0]!, conversaoContaId: '200' }, '9', acoes)).toBe('ausente')
    expect(await findAction('token', contas[0]!, '10', acoes)).toBe('ausente')
    for (const wrong of [{ type: 'WEBPAGE' }, { status: 'REMOVED' }]) {
      rows[100]!.acoes = [{ id: '9', name: 'Venda', ...serve, ...wrong }]
      expect(await findAction('token', contas[0]!, '9', acoes)).toBe('incompativel')
    }
  })

  it('ler de novo mantém o id interno da ação, que os vínculos citam', async () => {
    roots = ['100']
    rows = { 100: { clientes: [{ id: '100', descriptiveName: 'Loja' }], config: tracking('100'), acoes: [{ id: '9', name: 'Venda' }] } }
    const first = await discover('token', { contas: [], acoes: [] })
    const second = await discoverActions('token', first.contas, first.acoes)
    expect(String(second.acoes[0]!._id)).toBe(String(first.acoes[0]!._id))
  })
})
