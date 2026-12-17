import { describe, expect, it, vi } from 'vitest'

/**
 * Campos do cliente no segmento (ZC-87) ao gravar a campanha: `toDocument` valida e normaliza para a grafia da
 * definição (campo arquivado ainda vale, D2) e `segmentOf` devolve o filtro gravado — é ele que a aprovação usa
 * para congelar o público.
 */

const definitions = vi.hoisted(() => [
  { chave: 'categoria', rotulo: 'Categoria', tipo: 'lista', opcoes: ['Varejo', 'Atacado'], permissao: null, arquivadoEm: null, usos: { filtro: true } },
  { chave: 'antigo', rotulo: 'Antigo', tipo: 'lista_multipla', opcoes: ['X'], permissao: null, arquivadoEm: new Date() },
])
const chain = (value: () => unknown) => {
  const query = { select: () => query, sort: () => query, lean: () => Promise.resolve(value()) }
  return query
}
const mocks = vi.hoisted(() => ({ audience: vi.fn(), created: [] as Array<Record<string, unknown>>, stored: [] as Array<Record<string, unknown>> }))

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: vi.fn() }))
vi.mock('@/lib/pusher/channels', () => ({ publishCompanyEvent: vi.fn() }))
vi.mock('@/lib/db/models/Campaign', () => {
  // Criar: guarda o documento montado e para antes de reler (o detalhe não importa aqui).
  class Campaign {
    constructor(data: Record<string, unknown>) {
      mocks.created.push(data)
    }
    set() {}
    async save() {
      throw new Error('STOP')
    }
    static findOne() {
      return chain(() => null)
    }
    // Segmentos gravados que usam o campo (filtro de campo que deixou de ser elegível).
    static find() {
      return chain(() => mocks.stored)
    }
  }
  return { Campaign }
})
vi.mock('@/lib/db/models/AudiencePreset', () => ({ AudiencePreset: { find: () => chain(() => []) } }))
vi.mock('@/features/campaigns/services/audience-service', () => ({ computeAudience: mocks.audience, audienceScope: vi.fn() }))
vi.mock('@/lib/db/models/CampaignRecipient', () => ({ CampaignRecipient: {} }))
vi.mock('@/lib/db/models/Offer', () => ({ Offer: {} }))
vi.mock('@/lib/db/models/Product', () => ({ Product: {} }))
vi.mock('@/lib/db/models/CustomField', () => ({
  CustomField: { find: (filter: { companyId: string; chave: { $in: string[] } }) => chain(() => definitions.filter((def) => filter.chave.$in.includes(def.chave))) },
}))
vi.mock('@/features/custom-fields/services/custom-field-service', () => ({ getActiveCustomFields: async () => [] }))
vi.mock('@/features/goal-types/services/goal-type-service', () => ({ goalTypesByIds: vi.fn(async () => []) }))

import { createCampaign, toDocument } from '@/features/campaigns/services/campaign-service'
import { DEFAULT_CAMPAIGN } from '@/features/campaigns/schemas'
import { segmentOf } from '@/features/campaigns/services/campaign-dto'
import { companyCtx } from '../../helpers/auth'

type Filtros = { camposCliente?: Array<{ chave: string; valores: string[] }> }
const document = (camposCliente: Filtros['camposCliente']) => toDocument(companyCtx(['gerente']), { segmento: { filiais: 'todas', filtros: { camposCliente }, excluidos: [] } } as never)
const filtrosOf = (doc: Record<string, unknown>) => (doc.segmento as { filtros: Filtros }).filtros

describe('campos do cliente ao gravar a campanha', () => {
  it('grava na grafia da definição e aceita campo arquivado já gravado (rascunho antigo continua salvando)', async () => {
    mocks.stored = [{ segmento: { filtros: { camposCliente: [{ chave: 'antigo', valores: ['X'] }] } } }]
    const doc = await document([{ chave: 'categoria', valores: ['VAREJO'] }, { chave: 'antigo', valores: ['x'] }])
    expect(filtrosOf(doc).camposCliente).toEqual([{ chave: 'categoria', valores: ['Varejo'] }, { chave: 'antigo', valores: ['X'] }])
  })

  it('campo arquivado que nenhum segmento gravou → 422 (não abre filtro novo)', async () => {
    mocks.stored = []
    await expect(document([{ chave: 'antigo', valores: ['X'] }])).rejects.toMatchObject({ status: 422, code: 'SEGMENT_FIELD_INVALID' })
  })

  it('sem o filtro, a chave fica vazia', async () => {
    expect(filtrosOf(await document(undefined)).camposCliente).toBeUndefined()
  })

  it('opção fora da lista ou campo de outra empresa/inexistente → 422 SEGMENT_FIELD_INVALID', async () => {
    await expect(document([{ chave: 'categoria', valores: ['Governo'] }])).rejects.toMatchObject({ status: 422, code: 'SEGMENT_FIELD_INVALID' })
    await expect(document([{ chave: 'ramo', valores: ['A'] }])).rejects.toMatchObject({ status: 422, code: 'SEGMENT_FIELD_INVALID' })
  })

  it('criar: a estimativa usa a mesma grafia gravada (opção sem acento/caixa)', async () => {
    mocks.created = []
    mocks.audience.mockResolvedValue({ clientes: 3, contatos: 3, exclusoes: {} })
    const input = { ...DEFAULT_CAMPAIGN, nome: 'Varejo', segmento: { filiais: 'todas', filtros: { camposCliente: [{ chave: 'categoria', valores: ['varejo'] }] } } }
    await expect(createCampaign(companyCtx(['gerente']), input as never)).rejects.toThrow('STOP')
    expect(mocks.audience.mock.calls[0]![1]).toMatchObject({ filtros: { camposCliente: [{ chave: 'categoria', valores: ['Varejo'] }] } })
    expect(filtrosOf(mocks.created[0]!).camposCliente).toEqual([{ chave: 'categoria', valores: ['Varejo'] }])
    expect(mocks.created[0]!.publicoEstimado).toMatchObject({ clientes: 3 })
  })

  it('segmentOf relê o filtro gravado (base do congelamento na aprovação); gravado inválido some', () => {
    const read = (camposCliente: unknown) => segmentOf({ segmento: { filiais: 'todas', filtros: { camposCliente } } } as never).filtros.camposCliente
    expect(read([{ chave: 'categoria', valores: ['Varejo'] }])).toEqual([{ chave: 'categoria', valores: ['Varejo'] }])
    expect(read([])).toBeUndefined()
    expect(read([{ chave: 'Categoria!', valores: [] }])).toBeUndefined()
  })
})
