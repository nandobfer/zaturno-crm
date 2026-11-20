import { describe, expect, it } from 'vitest'
import { buildSuggestions, parseExtraction, type AnalysisContext } from '@/features/sales-agent/knowledge/suggestion-extraction'

const field = (chave: string, rotulo: string, tipo: string, opcoes: string[] = []) => ({ id: chave, chave, rotulo, tipo, opcoes, interno: false, permissao: null }) as unknown as AnalysisContext['attributes'][number]

const ctx = (overrides: Partial<AnalysisContext> = {}): AnalysisContext => ({
  familyAttribute: field('linha', 'Linha', 'lista', ['Carga', 'Passeio']),
  familiesWithCard: new Set(['Passeio']),
  attributes: [field('linha', 'Linha', 'lista', ['Carga', 'Passeio']), field('aplicacao', 'Aplicação', 'lista', ['Rodoviário', 'Misto']), field('obs', 'Observação', 'texto')],
  products: [
    { id: 'p1', nome: 'Pneu X Multi Z 295/80R22.5', sku: 'A1', campos: {} },
    { id: 'p2', nome: 'Pneu X Multi Z 275/80R22.5', sku: 'A2', campos: { aplicacao: 'Misto' } },
  ],
  ...overrides,
})

const extraction = (raw: Record<string, unknown>) => parseExtraction(JSON.stringify({ familias: [], fichas: [], modelos: [], atributosNovos: [], ...raw }))!

describe('sugestões a partir do que a IA leu', () => {
  it('família nova só quando não existe (sem acento/caixa); ficha só para família sem ficha', () => {
    const { drafts } = buildSuggestions(
      extraction({
        familias: [{ nome: 'carga', trecho: '' }, { nome: 'Recapagem', trecho: 'Bandas de recapagem' }],
        fichas: [
          { familia: 'Passeio', paraQueServe: 'Carros', trecho: '' },
          { familia: 'Recapagem', paraQueServe: 'Recapar pneus de carga', diferenciais: ['Mais vida'], trecho: 'Bandas' },
          { familia: 'Inexistente', paraQueServe: 'Nada', trecho: '' },
        ],
      }),
      ctx(),
    )
    expect(drafts.filter((draft) => draft.tipo === 'familia').map((draft) => draft.familia)).toEqual(['Recapagem'])
    const cards = drafts.filter((draft) => draft.tipo === 'ficha')
    expect(cards.map((draft) => draft.familia)).toEqual(['Recapagem'])
    expect(cards[0]!.dados).toMatchObject({ paraQueServe: 'Recapar pneus de carga', diferenciais: ['Mais vida'] })
  })

  it('sem o atributo de família, não sugere família nem ficha', () => {
    const { drafts } = buildSuggestions(extraction({ familias: [{ nome: 'Recapagem' }], fichas: [{ familia: 'Recapagem', paraQueServe: 'Recapar' }] }), ctx({ familyAttribute: null }))
    expect(drafts).toEqual([])
  })

  it('valor só para produto casado ao modelo e com o campo vazio; a opção da lista é a existente', () => {
    const { drafts, modelProducts } = buildSuggestions(extraction({ modelos: [{ modelo: 'X Multi Z', atributos: [{ atributo: 'aplicação', valor: 'rodoviario' }], trecho: 'X Multi Z: rodoviário' }] }), ctx())
    const values = drafts.filter((draft) => draft.tipo === 'valor')
    expect(values).toHaveLength(1)
    expect(values[0]).toMatchObject({ productId: 'p1', atributoChave: 'aplicacao', valor: 'Rodoviário', trecho: 'X Multi Z: rodoviário' })
    expect(modelProducts.get('X Multi Z')).toEqual(['p1', 'p2'])
  })

  it('atributo desconhecido vira atributo novo, e os valores esperam por ele', () => {
    const { drafts } = buildSuggestions(
      extraction({ modelos: [{ modelo: 'X Multi Z', atributos: [{ atributo: 'Tipo de piso', valor: 'Liso' }] }], atributosNovos: [{ rotulo: 'Tipo de piso', tipo: 'lista', opcoes: ['Liso', 'Borrachudo'] }] }),
      ctx(),
    )
    expect(drafts.filter((draft) => draft.tipo === 'atributo')).toEqual([expect.objectContaining({ atributoRotulo: 'Tipo de piso', dados: { tipo: 'lista', opcoes: ['Liso', 'Borrachudo'] } })])
    const values = drafts.filter((draft) => draft.tipo === 'valor')
    expect(values.map((draft) => draft.productId)).toEqual(['p1', 'p2'])
    expect(values.every((draft) => draft.atributoChave === null && draft.atributoRotulo === 'Tipo de piso')).toBe(true)
  })

  it('modelo sem produto no catálogo não gera sugestão de valor', () => {
    const { drafts } = buildSuggestions(extraction({ modelos: [{ modelo: 'X Line Energy', atributos: [{ atributo: 'Aplicação', valor: 'Rodoviário' }] }] }), ctx())
    expect(drafts).toEqual([])
  })

  it('JSON inválido da IA = nada; item inválido sai e o resto vale', () => {
    expect(parseExtraction('não é json')).toBeNull()
    const parsed = parseExtraction('```json\n{"familias":[{"nome":"Carga"}, 42],"modelos":"x"}\n```')
    expect(parsed?.familias).toEqual([{ nome: 'Carga', trecho: '' }])
    expect(parsed?.modelos).toEqual([])
  })
})
