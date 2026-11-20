import { describe, expect, it } from 'vitest'
import { searchCatalog, searchTokens, singular } from '@/features/sales-agent/utils/catalog-search'
import { resolveProducts } from '@/features/sales-agent/services/catalog-service'
import type { CatalogProduct } from '@/features/sales-agent/engine/types'

const product = (id: string, nome: string, patch: Partial<CatalogProduct> = {}): CatalogProduct => ({ id, nome, descricao: '', categoria: '', familia: null, atributos: {}, ...patch })

const catalog = [
  product('q1', 'Quarteirão com queijo', { categoria: 'Lanches' }),
  product('b1', 'Batata Frita', { categoria: 'Porções', descricao: 'Com ou sem sal' }),
  product('p1', 'Pneu 295/80 R22.5', { categoria: 'Pneus', familia: 'Linha A', atributos: { Medida: '295/80' } }),
  product('p2', 'Pneu 275/80 R22.5', { categoria: 'Pneus', familia: 'Linha B', atributos: { Medida: '275/80' } }),
]
const ids = (termo: string, filters: Record<string, unknown> = {}) => searchCatalog(catalog, { termo, ...filters }).produtos.map((item) => item.id)

describe('busca do catálogo do agente', () => {
  it('encontra "Batata Frita" por pergunta, plural, frase e erro de digitação (regressão)', () => {
    expect(ids('tem batata?')).toEqual(['b1'])
    expect(ids('batatas fritas')).toEqual(['b1'])
    expect(ids('só a batata')).toEqual(['b1'])
    expect(ids('batata fria')[0]).toBe('b1')
    expect(ids('batta')).toContain('b1')
  })

  it('tira palavras comuns e reduz o plural', () => {
    expect(searchTokens('Vocês têm pães e lanches?')).toEqual(['pao', 'lanche'])
    expect(singular('pneus')).toBe('pneu')
    expect(singular('portoes')).toBe('portao')
    expect(singular('chass')).toBe('chass')
  })

  it('ordena pelo que casa mais (nome pesa mais que categoria)', () => {
    expect(ids('pneu 295')[0]).toBe('p1')
    expect(ids('lanche')).toEqual(['q1'])
  })

  it('filtro de atributo sem resultado cai para a busca só pelo texto (relaxado)', () => {
    const result = searchCatalog(catalog, { termo: 'batata', atributos: { Medida: '295/80' } })
    expect(result.produtos.map((item) => item.id)).toEqual(['b1'])
    expect(result.relaxado).toBe(true)
    expect(searchCatalog(catalog, { termo: 'pneu', atributos: { Medida: '295/80' } })).toEqual({ produtos: [catalog[2]], relaxado: false })
  })

  it('sem nada compatível devolve vazio', () => {
    expect(ids('sorvete de pistache')).toEqual([])
  })

  it('ids devolvidos pelo modelo como nome também resolvem', () => {
    expect(resolveProducts(catalog, ['b1', 'Quarteirão com queijo', 'inventado']).map((item) => item.id)).toEqual(['b1', 'q1'])
  })
})
