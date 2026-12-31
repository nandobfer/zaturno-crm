import { afterEach, describe, expect, it, vi } from 'vitest'
import { formCreateSchema, serverSubmissionSchema, siteCreateSchema, submissionFieldsSchema, visitSchema } from '@/features/marketing/sites/schemas'
import { normalizeOrigin } from '@/features/marketing/sites/utils/origins'
import { fingerprintIfAvailable, readSigned, signPayload } from '@/features/marketing/sites/services/signing'
import { siteStatus, type SiteState } from '@/features/marketing/sites/utils/status'
import { isAdvertisingVisit, toReference, visitSource } from '@/features/marketing/sites/utils/visits'
import { apiSnippet, confirmSnippet, gtmSnippet, hiddenFieldsSnippet, pixelSnippet, scriptSnippet, whatsappSnippet, whatsappUrlSnippet } from '@/features/marketing/sites/utils/snippets'

const NOW = new Date('2026-12-20T12:00:00Z')
const visit = (extra: object = {}) => visitSchema.parse({ id: 'visita-0001', em: NOW.toISOString(), ...extra })

describe('origens autorizadas', () => {
  it('normaliza a origem exata e recusa http, caminho, curinga e credencial', () => {
    expect(normalizeOrigin(' https://WWW.Acme.com.br/ ')).toBe('https://www.acme.com.br')
    expect(normalizeOrigin('http://localhost:3000')).toBe('http://localhost:3000')
    for (const value of ['http://acme.com.br', 'https://acme.com.br/oferta', 'https://*', 'https://a:b@acme.com.br', 'null', 'acme.com.br']) expect(normalizeOrigin(value), value).toBeNull()
  })

  it('o cadastro remove repetidas e exige ao menos uma', () => {
    expect(siteCreateSchema.parse({ nome: 'Site', origens: ['https://acme.com.br', 'https://acme.com.br/'] }).origens).toEqual(['https://acme.com.br'])
    expect(siteCreateSchema.safeParse({ nome: 'Site', origens: [] }).success).toBe(false)
  })
})

describe('situação do site', () => {
  const state = (extra: Partial<SiteState> = {}): SiteState => ({ ativo: true, detectadoEm: null, ultimaSubmissaoEm: null, problema: null, pendencias: 0, formularios: [], ...extra })
  const form = { ativo: true, problema: null }
  it.each([
    ['aguardando_instalacao', state()],
    ['aguardando_instalacao', state({ ativo: false })],
    ['script_detectado', state({ detectadoEm: NOW })],
    ['aguardando_formulario', state({ detectadoEm: NOW, formularios: [form] })],
    ['recebendo', state({ detectadoEm: NOW, ultimaSubmissaoEm: NOW, formularios: [form] })],
    ['recebendo', state({ ultimaSubmissaoEm: NOW, formularios: [form] })],
    ['atencao', state({ detectadoEm: NOW, ultimaSubmissaoEm: NOW, pendencias: 1 })],
    ['atencao', state({ detectadoEm: NOW, formularios: [{ ativo: true, problema: 'Filial inativa' }] })],
    ['pausado', state({ ativo: false, detectadoEm: NOW, pendencias: 3 })],
  ])('%s', (expected, value) => expect(siteStatus(value, NOW)).toBe(expected))

  it('problema antigo sem repetir deixa de contar', () => {
    const problema = (days: number) => ({ categoria: 'campo_nao_encontrado' as const, em: new Date(NOW.getTime() - days * 86_400_000) })
    expect(siteStatus(state({ detectadoEm: NOW, problema: problema(1) }), NOW)).toBe('atencao')
    expect(siteStatus(state({ detectadoEm: NOW, problema: problema(8) }), NOW)).toBe('script_detectado')
  })
})

describe('visitas publicitárias', () => {
  it('a plataforma vem do identificador de clique, nunca de utm_source', () => {
    expect(visitSource(visit({ cliques: { gbraid: 'x' } }))).toBe('google')
    expect(visitSource(visit({ cliques: { fbclid: 'x' } }))).toBe('meta')
    expect(visitSource(visit({ utm: { source: 'google' } }))).toBe('outra')
  })

  it('sem parâmetro, só cookies da Meta ou macro não substituída não são interação', () => {
    expect(isAdvertisingVisit(visit())).toBe(false)
    expect(isAdvertisingVisit(visit({ cliques: { fbc: 'x', fbp: 'y' } }))).toBe(false)
    expect(isAdvertisingVisit(visit({ utm: { campaign: '{{campaign.name}}', id: '{campaignid}' } }))).toBe(false)
    expect(isAdvertisingVisit(visit({ utm: { campaign: 'verao' } }))).toBe(true)
  })

  it('id opaco nunca vira nome e mantém a caixa', () => {
    expect(toReference(null, '120210987654321')).toEqual({ id: '120210987654321', nome: null })
    expect(toReference('AbC', 'Verão')).toEqual({ id: 'AbC', nome: 'Verão' })
    expect(toReference('', null)).toBeNull()
  })

  it('recusa caminho com parâmetros ou fragmento', () => {
    for (const pagina of ['/a?email=x', '/a#b', 'https://acme.com.br/a']) expect(visitSchema.safeParse({ id: 'visita-0001', em: NOW.toISOString(), pagina }).success, pagina).toBe(false)
  })
})

describe('contratos públicos', () => {
  const form = { nome: 'Contato', identificador: 'contato', confirmacao: 'evento', mapeamento: { celular: 'fone' }, etapa: 'lead' }
  it('cada forma de confirmação exige o que ela usa', () => {
    const valid = (extra: object) => formCreateSchema.safeParse({ ...form, ...extra }).success
    expect(valid({})).toBe(true)
    expect(valid({ mapeamento: { nome: 'nome' } })).toBe(false)
    expect(valid({ confirmacao: 'api', mapeamento: {} })).toBe(true)
    expect(valid({ confirmacao: 'pagina_sucesso', confirmacaoValor: 'obrigado' })).toBe(false)
    expect(valid({ confirmacao: 'pagina_sucesso', confirmacaoValor: '/obrigado' })).toBe(true)
    expect(valid({ confirmacao: 'gtm', confirmacaoValor: '' })).toBe(false)
  })

  it('campos fora da lista, inclusive empresa, filial e lead, são recusados', () => {
    for (const extra of ['companyId', 'filialId', 'leadId', 'senha', 'mensagem']) expect(submissionFieldsSchema.safeParse({ nome: 'Maria', [extra]: 'x' }).success, extra).toBe(false)
  })

  it('o campo oculto é aceito como texto; vazio é envio sem origem; adulterado é erro', () => {
    const body = (atribuicao: unknown) => serverSubmissionSchema.safeParse({ submissaoId: 'a'.repeat(20), campos: {}, atribuicao })
    const pack = { comprovante: 'c'.repeat(30), visitas: [] }
    expect(body(JSON.stringify(pack)).data?.atribuicao).toEqual(pack)
    expect(body('').data?.atribuicao).toBeNull()
    expect(body('{"x":1}').success).toBe(false)
  })
})

describe('trechos de instalação', () => {
  it('identificam a instalação e nunca levam a credencial', () => {
    const context = { site: { publicId: 'site-publico' }, form: { identificador: 'contato', confirmacaoValor: '' }, empresa: 'acme', instalacao: { scriptUrl: 'https://crm.test/marketing/v1.js', apiUrl: 'https://crm.test/api' }, textos: { atribuicao: 1, compartilhamento: null } }
    expect(scriptSnippet(context)).toContain('data-site="site-publico"')
    expect(gtmSnippet(context)).toContain('"site-publico"')
    const pixel = (value: typeof context) => pixelSnippet(value, { pixelId: '77777', evento: 'Lead' })
    for (const snippet of [confirmSnippet, pixel, hiddenFieldsSnippet, apiSnippet]) expect(snippet(context)).toContain('contato')
    const botao = { identificador: 'orcamento', numero: { titulo: 'Vendas', canal: 'meta' as const, telefone: '5545999887766' } }
    expect(whatsappSnippet({ ...context, botao })).toContain('href="https://wa.me/5545999887766" data-zaturno-whatsapp="orcamento"')
    expect(whatsappUrlSnippet({ ...context, botao })).toContain('zaturnoMarketing.whatsapp("orcamento", endereco)')
    for (const snippet of [scriptSnippet, gtmSnippet, confirmSnippet, pixel, hiddenFieldsSnippet, apiSnippet, whatsappSnippet, whatsappUrlSnippet]) expect(snippet({ ...context, botao })).not.toContain('zms_')
  })
})

describe('assinaturas', () => {
  afterEach(() => vi.unstubAllEnvs())
  it('sem a chave de criptografia a impressão é nula, para revogar e eliminar continuarem funcionando', () => {
    vi.stubEnv('INTEGRATIONS_ENCRYPTION_KEY', '')
    expect(fingerprintIfAvailable('telefone', 'c1', '5545999887766')).toBeNull()
  })

  it('a impressão muda por empresa; conteúdo alterado ou de outra finalidade não é lido', () => {
    vi.stubEnv('INTEGRATIONS_ENCRYPTION_KEY', Buffer.alloc(32, 7).toString('base64'))
    expect(fingerprintIfAvailable('telefone', 'c1', '55')).not.toBe(fingerprintIfAvailable('telefone', 'c2', '55'))
    const token = signPayload('sessao', { s: 'site' })
    expect(readSigned('sessao', token)).toEqual({ s: 'site' })
    expect(readSigned('consentimento', token)).toBeNull()
    expect(readSigned('sessao', `x${token}`)).toBeNull()
  })
})
