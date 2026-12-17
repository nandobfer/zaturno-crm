import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  clients: [] as Array<Record<string, unknown>>,
  /** Valores de `campos` por cliente: o mock do `Client.find` aplica a condição `campos.{chave} $in`. */
  campos: {} as Record<string, Record<string, string | string[]>>,
  clientFind: vi.fn(),
  definitions: [] as Array<Record<string, unknown>>,
}))
const chain = (value: () => unknown) => {
  const query = { select: () => query, sort: () => query, lean: () => Promise.resolve(value()) }
  return query
}
/** `{ "campos.categoria": { $in: [...] } }` → clientes com alguma das opções. */
const matchFields = (filter: Record<string, unknown>) =>
  mocks.clients.filter((client) =>
    Object.entries(filter).every(([path, condition]) => {
      if (!path.startsWith('campos.')) return true
      const value = mocks.campos[String(client._id)]?.[path.slice('campos.'.length)]
      const wanted = (condition as { $in: string[] }).$in
      return Array.isArray(value) ? value.some((item) => wanted.includes(item)) : value !== undefined && wanted.includes(value)
    }),
  )

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/db/models/Client', () => ({ Client: { find: mocks.clientFind } }))
vi.mock('@/lib/db/models/CustomField', () => ({ CustomField: { find: () => chain(() => mocks.definitions) } }))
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

import { computeAudience } from '@/features/campaigns/services/audience-service'
import { normalizeSegmentClientFields } from '@/features/campaigns/services/segment-client-fields'
import { evaluateAudience, type AudienceClient } from '@/features/campaigns/utils/audience'
import { activeFilterKeys, filterGroupOf, filterText, groupSummary, removeFilter } from '@/features/campaigns/utils/segment-filters'
import { setClientField } from '@/features/campaigns/utils/client-field-filter'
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
  mocks.clientFind.mockImplementation((filter: Record<string, unknown>) => chain(() => matchFields(filter)))
  mocks.definitions = [
    { chave: 'categoria', rotulo: 'Categoria', tipo: 'lista', opcoes: ['Varejo', 'Atacado', 'Indústria'], permissao: null },
    { chave: 'porte', rotulo: 'Porte', tipo: 'lista_multipla', opcoes: ['Pequeno', 'Grande'], permissao: null },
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

  it('consulta campos.{chave} $in da empresa: lista vale qualquer opção e lista múltipla basta uma', async () => {
    const result = await computeAudience(companyCtx(['admin']), segment({ camposCliente: [categoria('Varejo', 'Atacado'), { chave: 'porte', valores: ['Grande'] }] }))
    expect(result.incluidos.map((item) => item.id).sort()).toEqual(['a', 'c'])
    expect(fieldQueries()).toHaveLength(2)
    expect(fieldQueries()[0]![0]).toEqual({ companyId: IDS.companyA, 'campos.categoria': { $in: ['Varejo', 'Atacado'] } })
  })

  it('combinado com a etapa do funil, só entra quem atende aos dois', async () => {
    const result = await computeAudience(companyCtx(['admin']), segment({ etapas: ['lead'], camposCliente: [categoria('Varejo')] }))
    expect(result.incluidos.map((item) => item.id)).toEqual(['a'])
    // b é Varejo mas está em negociação (só a etapa tira); c e d estão em lead sem Varejo (só o campo tira).
    expect(result.porFiltro).toEqual({ etapas: 1, 'camposCliente:categoria': 2 })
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

  it('trocar as opções mantém a posição do campo; vazio tira o campo', () => {
    const current = [categoria('Varejo'), { chave: 'porte', valores: ['G'] }]
    expect(setClientField(current, 'categoria', ['Atacado'])).toEqual([categoria('Atacado'), { chave: 'porte', valores: ['G'] }])
    expect(setClientField(current, 'ramo', ['X'])).toHaveLength(3)
    expect(setClientField([categoria('Varejo')], 'categoria', [])).toBeUndefined()
  })
})
