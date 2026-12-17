import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  clients: [] as Array<Record<string, unknown>>,
  /** Valores de `campos` por cliente: o mock do `Client.find` aplica a condição `campos.{chave} $exists` e devolve o valor. */
  campos: {} as Record<string, Record<string, string | string[]>>,
  clientFind: vi.fn(),
  definitions: [] as Array<Record<string, unknown>>,
  /** Segmentos gravados nos públicos prontos (opções já gravadas de campo que deixou de ser elegível). */
  presets: [] as Array<Record<string, unknown>>,
  /** Gravação concorrente: roda no momento da leitura dos clientes do campo (antes de devolver os registros). */
  onFieldRead: null as null | (() => void),
}))
const chain = (value: () => unknown) => {
  const query = { select: () => query, sort: () => query, lean: () => Promise.resolve(value()) }
  return query
}
/** `{ "campos.categoria": { $exists: true } }` → os clientes com o campo preenchido, com o valor (`select`). */
const fieldRows = (filter: Record<string, unknown>) => {
  const path = Object.keys(filter).find((key) => key.startsWith('campos.'))
  if (!path) return mocks.clients
  mocks.onFieldRead?.()
  const chave = path.slice('campos.'.length)
  return mocks.clients
    .filter((client) => mocks.campos[String(client._id)]?.[chave] !== undefined)
    .map((client) => ({ _id: client._id, campos: { [chave]: mocks.campos[String(client._id)]![chave] } }))
}

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/db/models/Client', () => ({ Client: { find: mocks.clientFind } }))
vi.mock('@/lib/db/models/CustomField', () => ({ CustomField: { find: () => chain(() => mocks.definitions) } }))
vi.mock('@/lib/db/models/AudiencePreset', () => ({ AudiencePreset: { find: () => chain(() => mocks.presets) } }))
vi.mock('@/features/custom-fields/services/custom-field-service', () => ({ getActiveCustomFields: async () => [] }))
vi.mock('@/lib/db/models/Contact', () => ({
  Contact: { find: () => chain(() => mocks.clients.map((client) => ({ _id: `c-${client._id}`, clientId: client._id, whatsappValido: true }))) },
}))
vi.mock('@/lib/db/models/Lead', () => ({ Lead: { find: () => chain(() => mocks.clients.map((client) => ({ clientId: client._id, etapa: client._id === 'b' ? 'negociacao' : 'lead' }))) } }))
vi.mock('@/lib/db/models/CampaignRecipient', () => ({ CampaignRecipient: { find: () => chain(() => []) } }))
vi.mock('@/lib/db/models/Branch', () => ({ Branch: { findOne: () => chain(() => null) } }))
vi.mock('@/lib/db/models/Offer', () => ({ Offer: { findOne: () => chain(() => null) } }))
vi.mock('@/lib/db/models/Product', () => ({ Product: { find: () => chain(() => []) } }))
vi.mock('@/features/users/services/user-display-names', () => ({ userDisplayNames: async () => new Map() }))
vi.mock('@/features/clients/services/purchase-status-service', () => ({ getPurchaseRules: async () => ({}), clientPurchaseStatus: () => ({ status: 'ativo' }) }))
vi.mock('@/features/purchase-history/services/purchase-history-service', () => ({
  purchaseHistoryAvailability: async () => ({ disponivel: false, context: null }),
  purchaseTotals: vi.fn(),
  clientsWhoPurchasedBetween: vi.fn(),
}))
vi.mock('@/features/classificador/services/audience-classificador', () => ({ loadClassificadorAudience: async () => null, clientsWhoBought: vi.fn() }))
vi.mock('@/features/unclosed-quotes/services/unclosed-quotes-service', () => ({ loadUnclosedQuotes: vi.fn() }))

import { computeAudience, evaluatePrepared, prepareAudience, withClientFieldMatches } from '@/features/campaigns/services/audience-service'
import { segmentOf } from '@/features/campaigns/services/campaign-dto'
import { Campaign } from '@/lib/db/models/Campaign'
import { normalizeSegmentClientFields, withValidClientFields } from '@/features/campaigns/services/segment-client-fields'
import { evaluateAudience, type AudienceClient } from '@/features/campaigns/utils/audience'
import { activeFilterKeys, filterGroupOf, filterText, groupSummary, removeFilter } from '@/features/campaigns/utils/segment-filters'
import { audienceQueryUsesClientFields, setClientField } from '@/features/campaigns/utils/client-field-filter'
import { segmentSummary } from '@/features/campaigns/utils/segment-summary'
import { segmentSchema } from '@/features/campaigns/schemas'
import { companyCtx, IDS } from '../../helpers/auth'

const client = (id: string, extra: Partial<AudienceClient> = {}): AudienceClient => ({
  id,
  filialId: 'f1',
  cidade: 'Cascavel',
  uf: 'PR',
  optOut: false,
  contatos: [{ id: `c-${id}`, whatsappValido: true }],
  etapa: 'lead',
  interesse: null,
  campanhas: [],
  situacaoCompra: 'ativo',
  frequencia12m: null,
  frequencia24m: null,
  ...extra,
})

const categoria = (...valores: string[]) => ({ chave: 'categoria', valores })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.clients = [
    { _id: 'a', filialId: IDS.branch1, cidade: 'Cascavel', uf: 'PR' },
    { _id: 'b', filialId: IDS.branch1, cidade: 'Cascavel', uf: 'PR' },
    { _id: 'c', filialId: IDS.branch1, cidade: 'Cascavel', uf: 'PR' },
    { _id: 'd', filialId: IDS.branch1, cidade: 'Cascavel', uf: 'PR' },
  ]
  mocks.campos = { a: { categoria: 'Varejo', porte: ['Grande'] }, b: { categoria: 'Varejo' }, c: { categoria: 'Atacado', porte: ['Pequeno', 'Grande'] } }
  mocks.clientFind.mockImplementation((filter: Record<string, unknown>) => chain(() => fieldRows(filter)))
  mocks.onFieldRead = null
  mocks.definitions = [
    { chave: 'categoria', rotulo: 'Categoria', tipo: 'lista', opcoes: ['Varejo', 'Atacado', 'Indústria'], permissao: null, usos: { filtro: true } },
    { chave: 'porte', rotulo: 'Porte', tipo: 'lista_multipla', opcoes: ['Pequeno', 'Grande'], permissao: null, usos: { filtro: true } },
    { chave: 'frota', rotulo: 'Frota', tipo: 'numero', opcoes: [], permissao: null },
    { chave: 'credito', rotulo: 'Faixa de crédito', tipo: 'lista', opcoes: ['A'], permissao: 'clients.credit.view' },
  ]
})

describe('filtro "Dados do cliente" na régua do público', () => {
  it('quem tem a opção entra; quem não tem sai por "Fora dos filtros" e o painel conta o campo', () => {
    const clients = [client('a', { camposCliente: { categoria: true } }), client('b', { camposCliente: { categoria: false } }), client('x')]
    const result = evaluateAudience(clients, { filiais: 'todas', filtros: { camposCliente: [categoria('Varejo')] } })
    expect(result.incluidos.map((item) => item.id)).toEqual(['a'])
    expect(result.exclusoes.foraFiltros).toBe(2)
    expect(result.porFiltro).toEqual({ 'camposCliente:categoria': 2 })
  })

  it('dois campos se somam (E) e também se somam à etapa do funil', () => {
    const clients = [
      client('a', { camposCliente: { categoria: true, porte: true } }),
      client('b', { camposCliente: { categoria: true, porte: false } }),
      client('c', { etapa: 'negociacao', camposCliente: { categoria: true, porte: true } }),
    ]
    const result = evaluateAudience(clients, { filiais: 'todas', filtros: { etapas: ['lead'], camposCliente: [categoria('Varejo'), { chave: 'porte', valores: ['Grande'] }] } })
    expect(result.incluidos.map((item) => item.id)).toEqual(['a'])
    expect(result.porFiltro).toEqual({ 'camposCliente:porte': 1, etapas: 1 })
  })
})

describe('filtro "Dados do cliente" calculado pelo serviço', () => {
  const segment = (filtros: Record<string, unknown>) => ({ filiais: 'todas', filtros }) as never
  const fieldQueries = () => mocks.clientFind.mock.calls.filter(([filter]) => Object.keys(filter as object).some((key) => key.startsWith('campos.')))

  it('sem o filtro, nenhuma consulta extra aos clientes', async () => {
    const result = await computeAudience(companyCtx(['admin']), segment({}))
    expect(result.clientes).toBe(4)
    expect(mocks.clientFind).toHaveBeenCalledTimes(1)
    expect(fieldQueries()).toHaveLength(0)
  })

  it('uma leitura por campo, na empresa: lista vale qualquer opção e lista múltipla basta uma', async () => {
    const result = await computeAudience(companyCtx(['admin']), segment({ camposCliente: [categoria('Varejo', 'Atacado'), { chave: 'porte', valores: ['Grande'] }] }))
    expect(result.incluidos.map((item) => item.id).sort()).toEqual(['a', 'c'])
    expect(fieldQueries()).toHaveLength(2)
    expect(fieldQueries()[0]![0]).toEqual({ companyId: IDS.companyA, 'campos.categoria': { $exists: true } })
  })

  it('gravado pelo modelo da campanha e relido (base da aprovação): só a categoria escolhida entra', async () => {
    const stored = new Campaign({ companyId: IDS.companyA, codigo: 'CMP-0001', nome: 'Atacado', segmento: { filiais: 'todas', filtros: { camposCliente: [categoria('Atacado')] } } }).toObject()
    const result = await computeAudience(companyCtx(['admin']), segmentOf(stored as never))
    // c é Atacado; a e b têm outra categoria; d não tem o campo.
    expect(result.incluidos.map((item) => item.id)).toEqual(['c'])
    expect(result.exclusoes.foraFiltros).toBe(3)
  })

  it('opção que mudou só de grafia na definição (Indústria → Industria): prévia (grafia atual) e aprovação (grafia gravada) acham os mesmos clientes', async () => {
    // Clientes e segmento gravados com "Indústria"; a definição passou a "Industria" sem regravar ninguém.
    mocks.campos = { a: { categoria: 'Indústria' }, b: { categoria: 'Varejo' }, c: { categoria: 'Indústria' } }
    mocks.definitions = [{ chave: 'categoria', rotulo: 'Categoria', tipo: 'lista', opcoes: ['Varejo', 'Industria'], permissao: null, usos: { filtro: true } }]
    const stored = segmentOf(new Campaign({ companyId: IDS.companyA, codigo: 'CMP-0002', nome: 'Indústria', segmento: { filiais: 'todas', filtros: { camposCliente: [categoria('Indústria')] } } }).toObject() as never)
    const preview = await withValidClientFields(IDS.companyA, stored)
    expect(preview.filtros.camposCliente).toEqual([categoria('Industria')])
    const [fromPreview, fromApproval] = [await computeAudience(companyCtx(['admin']), preview), await computeAudience(companyCtx(['admin']), stored)]
    expect(fromPreview.incluidos.map((item) => item.id).sort()).toEqual(['a', 'c'])
    expect(fromApproval.incluidos.map((item) => item.id).sort()).toEqual(['a', 'c'])
  })

  it('públicos prontos: a leitura do campo fica no escopo (filial e carteira) e é feita uma vez por campo para todos os cartões', async () => {
    const ctx = companyCtx(['admin'])
    const prepared = await prepareAudience(ctx, null, { filiais: [IDS.branch1], vendedores: [IDS.user] })
    mocks.clientFind.mockClear()
    const presets = [[categoria('Varejo')], [categoria('Atacado')], [categoria('VAREJO'), { chave: 'porte', valores: ['Grande'] }]]
    const base = await withClientFieldMatches(ctx, prepared, presets.map((camposCliente) => ({ camposCliente })))
    // A base guarda só os ids de cada critério (Varejo e VAREJO são o mesmo), nunca os valores brutos do campo.
    expect([...base.clientFieldSets!.values()].map((ids) => [...ids].sort())).toEqual([['a', 'b'], ['c'], ['a', 'c']])
    const counts = []
    for (const camposCliente of presets) counts.push((await evaluatePrepared(ctx, base, { filiais: 'todas', filtros: { camposCliente } })).clientes)
    expect(counts).toEqual([2, 1, 1])
    // Categoria e Porte: uma leitura cada, para os três cartões.
    expect(fieldQueries()).toHaveLength(2)
    const [filter] = fieldQueries()[0]! as [Record<string, { $in: unknown[] }>]
    expect(filter['campos.categoria']).toEqual({ $exists: true })
    expect(filter.filialId!.$in.map(String)).toEqual([IDS.branch1])
    expect(filter.vendedorId!.$in.map(String)).toEqual([IDS.user])
  })

  it('cartões com opções que só coincidem se juntadas (A ou B × uma opção com A e B separados por U+0000) não dividem a contagem', async () => {
    const juntas = 'A\u0000B'
    mocks.campos = { a: { categoria: 'A' }, b: { categoria: 'B' }, c: { categoria: juntas } }
    const ctx = companyCtx(['admin'])
    const presets = [[categoria('A', 'B')], [categoria(juntas)]]
    const base = await withClientFieldMatches(ctx, await prepareAudience(ctx), presets.map((camposCliente) => ({ camposCliente })))
    expect(base.clientFieldSets!.size).toBe(2)
    const counts = []
    for (const camposCliente of presets) counts.push((await evaluatePrepared(ctx, base, { filiais: 'todas', filtros: { camposCliente } })).clientes)
    expect(counts).toEqual([2, 1])
  })

  it('cliente salvo com a grafia atual durante a aprovação entra: a correspondência é decidida sobre a mesma leitura', async () => {
    mocks.campos = { a: { categoria: 'Indústria' }, b: { categoria: 'Varejo' } }
    mocks.definitions = [{ chave: 'categoria', rotulo: 'Categoria', tipo: 'lista', opcoes: ['Varejo', 'Industria'], permissao: null, usos: { filtro: true } }]
    // Na hora da leitura, alguém salva o cliente c com a grafia atual da definição.
    mocks.onFieldRead = () => {
      mocks.campos.c = { categoria: 'Industria' }
    }
    const result = await computeAudience(companyCtx(['admin']), { filiais: 'todas', filtros: { camposCliente: [categoria('Indústria')] } })
    expect(result.incluidos.map((item) => item.id).sort()).toEqual(['a', 'c'])
  })

  it('opções que a definição mantém distintas (Straße e Strasse) não se misturam', async () => {
    mocks.campos = { a: { categoria: 'Straße' }, b: { categoria: 'Strasse' }, c: { categoria: 'STRASSE' } }
    mocks.definitions = [{ chave: 'categoria', rotulo: 'Categoria', tipo: 'lista', opcoes: ['Straße', 'Strasse'], permissao: null, usos: { filtro: true } }]
    const strasse = await computeAudience(companyCtx(['admin']), await withValidClientFields(IDS.companyA, { filiais: 'todas', filtros: { camposCliente: [categoria('Strasse')] } }))
    expect(strasse.incluidos.map((item) => item.id).sort()).toEqual(['b', 'c'])
    const strasseEszett = await computeAudience(companyCtx(['admin']), await withValidClientFields(IDS.companyA, { filiais: 'todas', filtros: { camposCliente: [categoria('Straße')] } }))
    expect(strasseEszett.incluidos.map((item) => item.id)).toEqual(['a'])
  })

  it('combinado com a etapa do funil, só entra quem atende aos dois', async () => {
    const result = await computeAudience(companyCtx(['admin']), segment({ etapas: ['lead'], camposCliente: [categoria('Varejo')] }))
    expect(result.incluidos.map((item) => item.id)).toEqual(['a'])
    // b é Varejo mas está em negociação (só a etapa tira); c e d estão em lead sem Varejo (só o campo tira).
    expect(result.porFiltro).toEqual({ etapas: 1, 'camposCliente:categoria': 2 })
  })
})

describe('validação do segmento recebido (prévia, lista, demanda, criar e editar)', () => {
  it('campo que não pode segmentar é recusado antes de qualquer consulta; o válido vai na grafia do campo', async () => {
    await expect(withValidClientFields(IDS.companyA, { filtros: { camposCliente: [{ chave: 'frota', valores: ['10'] }] } })).rejects.toMatchObject({ status: 422, code: 'SEGMENT_FIELD_INVALID' })
    await expect(withValidClientFields(IDS.companyA, { filtros: { camposCliente: [{ chave: 'credito', valores: ['A'] }] } })).rejects.toMatchObject({ status: 422 })
    expect(mocks.clientFind).not.toHaveBeenCalled()
    expect(await withValidClientFields(IDS.companyA, { filiais: 'todas', filtros: { camposCliente: [categoria('varejo')] } })).toEqual({ filiais: 'todas', filtros: { camposCliente: [categoria('Varejo')] } })
    const semCampos = { filiais: 'todas', filtros: { ufs: ['PR'] } }
    expect(await withValidClientFields(IDS.companyA, semCampos)).toBe(semCampos)
  })
})

describe('campo que deixou de ser elegível (arquivado ou sem "Filtro na lista")', () => {
  const campaignFind = () => vi.spyOn(Campaign, 'find')
  beforeEach(() => {
    mocks.definitions = [
      { chave: 'categoria', rotulo: 'Categoria', tipo: 'lista', opcoes: ['Varejo', 'Atacado'], permissao: null, usos: { lista: true, filtro: false, funil: false } },
      { chave: 'porte', rotulo: 'Porte', tipo: 'lista', opcoes: ['Pequeno', 'Grande'], permissao: null, arquivadoEm: new Date() },
    ]
    mocks.presets = []
  })

  it('campo legado sem a marca "Filtro na lista" e sem segmento gravado: filtro novo recusado (422), como o catálogo', async () => {
    mocks.definitions = [{ chave: 'ramo', rotulo: 'Ramo', tipo: 'lista', opcoes: ['Agro'], permissao: null }]
    campaignFind().mockReturnValue(chain(() => []) as never)
    await expect(withValidClientFields(IDS.companyA, { filtros: { camposCliente: [{ chave: 'ramo', valores: ['Agro'] }] } })).rejects.toMatchObject({ status: 422, code: 'SEGMENT_FIELD_INVALID' })
    expect(mocks.clientFind).not.toHaveBeenCalled()
  })

  it('filtro novo é recusado (422) sem consultar clientes, mesmo com opção válida', async () => {
    campaignFind().mockReturnValue(chain(() => []) as never)
    await expect(withValidClientFields(IDS.companyA, { filtros: { camposCliente: [categoria('Varejo')] } })).rejects.toMatchObject({ status: 422, code: 'SEGMENT_FIELD_INVALID' })
    await expect(normalizeSegmentClientFields(IDS.companyA, [{ chave: 'porte', valores: ['Grande'] }])).rejects.toMatchObject({ status: 422 })
    expect(mocks.clientFind).not.toHaveBeenCalled()
  })

  it('filtro já gravado numa campanha ou público pronto continua valendo só com as opções gravadas', async () => {
    campaignFind().mockReturnValue(chain(() => [{ segmento: { filtros: { camposCliente: [categoria('varejo')] } } }]) as never)
    mocks.presets = [{ filtros: { camposCliente: [{ chave: 'porte', valores: ['Grande'] }] } }]
    expect(await normalizeSegmentClientFields(IDS.companyA, [categoria('Varejo'), { chave: 'porte', valores: ['grande'] }])).toEqual([categoria('Varejo'), { chave: 'porte', valores: ['Grande'] }])
    // Opção que nunca foi gravada num segmento: não abre filtro novo pelo campo desmarcado.
    await expect(normalizeSegmentClientFields(IDS.companyA, [categoria('Varejo', 'Atacado')])).rejects.toMatchObject({ status: 422 })
  })
})

describe('validação ao gravar', () => {
  it('normaliza acento/caixa para a grafia da definição e tira repetidas', async () => {
    expect(await normalizeSegmentClientFields(IDS.companyA, [categoria('varejo', 'INDUSTRIA', 'Varejo')])).toEqual([categoria('Varejo', 'Indústria')])
    expect(await normalizeSegmentClientFields(IDS.companyA, undefined)).toBeUndefined()
  })

  it.each([
    ['campo inexistente', { chave: 'ramo', valores: ['X'] }],
    ['campo que não é lista', { chave: 'frota', valores: ['1'] }],
    ['campo com permissão própria', { chave: 'credito', valores: ['A'] }],
    ['opção fora da lista', categoria('Varejo', 'Governo')],
  ])('%s → 422 SEGMENT_FIELD_INVALID', async (_case, campo) => {
    await expect(normalizeSegmentClientFields(IDS.companyA, [campo])).rejects.toMatchObject({ status: 422, code: 'SEGMENT_FIELD_INVALID' })
  })

  it('o schema recusa campo repetido e campo sem opção', () => {
    const parse = (camposCliente: unknown) => segmentSchema.safeParse({ filiais: 'todas', filtros: { camposCliente } }).success
    expect(parse([categoria('Varejo')])).toBe(true)
    expect(parse([categoria('Varejo'), categoria('Atacado')])).toBe(false)
    expect(parse([categoria()])).toBe(false)
  })
})

describe('textos do filtro "Dados do cliente"', () => {
  const filtros = { etapas: ['lead'], camposCliente: [categoria('Varejo', 'Atacado'), { chave: 'porte', valores: ['P', 'M', 'G', 'GG'] }] }
  const names = { clientFieldLabel: (chave: string) => ({ categoria: 'Categoria', porte: 'Porte' })[chave] }

  it('cada campo é uma linha do painel, no grupo "Dados do cliente"', () => {
    expect(activeFilterKeys(filtros)).toEqual(['etapas', 'camposCliente:categoria', 'camposCliente:porte'])
    expect(filterGroupOf('camposCliente:categoria')).toBe('cliente')
    expect(filterText(filtros, 'camposCliente:categoria', names)).toEqual({ label: 'Categoria', value: 'Varejo, Atacado' })
    expect(filterText(filtros, 'camposCliente:porte', names)).toEqual({ label: 'Porte', value: '4 opções' })
    expect(filterText(filtros, 'camposCliente:categoria')).toEqual({ label: 'Campo do cliente', value: 'Varejo, Atacado' })
  })

  it('o X tira só aquele campo; o último leva o filtro junto', () => {
    expect(removeFilter(filtros, 'camposCliente:categoria').camposCliente).toEqual([{ chave: 'porte', valores: ['P', 'M', 'G', 'GG'] }])
    expect(removeFilter({ camposCliente: [categoria('Varejo')] }, 'camposCliente:categoria').camposCliente).toBeUndefined()
  })

  it('resumo do grupo, padrão e resumo do segmento', () => {
    expect(groupSummary(filtros, 'cliente', names)).toEqual({ text: 'Categoria: Varejo, Atacado · Porte: 4 opções', count: 2 })
    expect(groupSummary({}, 'cliente')).toEqual({ text: 'Qualquer categoria e dado do cliente', count: 0 })
    expect(segmentSummary({ filiais: 'todas', filtros }, names)).toContain('Categoria: Varejo, Atacado')
  })

  it('tempo real: cliente editado/importado/sincronizado só recalcula o público que filtra por campos do cliente', () => {
    const key = (tipo: string, segmento: unknown) => ['campaigns', 'acme', tipo, JSON.stringify(segmento)]
    const comCampo = { filiais: 'todas', filtros: { camposCliente: [categoria('Varejo')] } }
    const semCampo = { filiais: 'todas', filtros: { ufs: ['PR'] } }
    expect(audienceQueryUsesClientFields(key('audience', comCampo), undefined, 'acme')).toBe(true)
    expect(audienceQueryUsesClientFields(key('audience-clients', comCampo), undefined, 'acme')).toBe(true)
    expect(audienceQueryUsesClientFields(key('stock-demand', comCampo), undefined, 'acme')).toBe(true)
    // Edição irrelevante para o público aberto: sem campo do cliente no segmento, nada recalcula.
    expect(audienceQueryUsesClientFields(key('audience', semCampo), undefined, 'acme')).toBe(false)
    expect(audienceQueryUsesClientFields(key('audience', comCampo), undefined, 'outra')).toBe(false)
    expect(audienceQueryUsesClientFields(['campaigns', 'acme', 'list'], undefined, 'acme')).toBe(false)
    expect(audienceQueryUsesClientFields(['campaigns', 'acme', 'ready-audiences', '{}'], [{ filtros: { camposCliente: [categoria('Varejo')] } }], 'acme')).toBe(true)
    expect(audienceQueryUsesClientFields(['campaigns', 'acme', 'ready-audiences', '{}'], [{ filtros: { ufs: ['PR'] } }], 'acme')).toBe(false)
  })

  it('trocar as opções mantém a posição do campo; vazio tira o campo', () => {
    const current = [categoria('Varejo'), { chave: 'porte', valores: ['G'] }]
    expect(setClientField(current, 'categoria', ['Atacado'])).toEqual([categoria('Atacado'), { chave: 'porte', valores: ['G'] }])
    expect(setClientField(current, 'ramo', ['X'])).toHaveLength(3)
    expect(setClientField([categoria('Varejo')], 'categoria', [])).toBeUndefined()
  })
})
