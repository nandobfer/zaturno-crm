import { describe, expect, it } from 'vitest'
import { ACTIVE_PRICE_MESSAGE, activeBasePriceIssue, isSellablePrice, PRICE_POSITIVE_MESSAGE, priceValuesRule } from '@/features/products/price-rules'
import { productInputSchema, productPriceInputSchema } from '@/features/products/schemas'

const product = (over: Record<string, unknown> = {}) => ({ sku: 'QA-0001', nome: 'Produto QA', descricao: '', categoria: '', unidade: 'un', preco: 0, ativo: true, ...over })
const issues = (result: { success: boolean; error?: { issues: Array<{ path: PropertyKey[]; message: string }> } }) => (result.success ? [] : result.error!.issues.map((issue) => [issue.path.join('.'), issue.message]))

describe('preço maior que zero (#54)', () => {
  it('produto ativo exige preço à vista maior que R$ 0,00; inativo pode ficar com 0', () => {
    expect(activeBasePriceIssue(true, 0)).toBe(ACTIVE_PRICE_MESSAGE)
    expect(activeBasePriceIssue(true, null)).toBe(ACTIVE_PRICE_MESSAGE)
    expect(activeBasePriceIssue(true, 0.01)).toBeNull()
    expect(activeBasePriceIssue(false, 0)).toBeNull()
    expect(isSellablePrice(0)).toBe(false)
    expect(isSellablePrice(null)).toBe(false)
    expect(isSellablePrice(10)).toBe(true)
  })

  it('critérios 1 e 2: o schema do produto (tela e API) marca o erro no Preço à vista só do ativo', () => {
    expect(issues(productInputSchema.safeParse(product()))).toEqual([['preco', 'Produto ativo precisa de preço maior que R$ 0,00']])
    expect(productInputSchema.safeParse(product({ ativo: false })).success).toBe(true)
    expect(productInputSchema.safeParse(product({ preco: 10 })).success).toBe(true)
    // Já existia: negativo continua recusado.
    expect(issues(productInputSchema.safeParse(product({ preco: -1, ativo: false })))).toEqual([['preco', 'O preço não pode ser negativo']])
  })

  it('critério 4: linha de preço do produto ativo com 0 é recusada com a condição; vazio = sem preço', () => {
    expect(priceValuesRule({ a_vista: 100, '6x': 0 }, true)).toEqual({ erro: PRICE_POSITIVE_MESSAGE, chave: '6x' })
    expect(priceValuesRule({ a_vista: 0 }, true)).toEqual({ erro: 'Informe um preço maior que R$ 0,00 ou deixe vazio', chave: 'a_vista' })
    expect(priceValuesRule({ a_vista: 100, '6x': null, '2x': undefined }, true)).toEqual({ valores: { a_vista: 100 } })
  })

  it('produto inativo: à vista 0 fica, 0 nas demais condições sai (sem preço)', () => {
    expect(priceValuesRule({ a_vista: 0, '6x': 0, '2x': 50 }, false)).toEqual({ valores: { a_vista: 0, '2x': 50 } })
  })

  it('o schema da aba Preços aceita vazio (null) e deixa o 0 para a regra do produto', () => {
    const parsed = productPriceInputSchema.parse({ uf: 'pr', vigenteDesde: '2099-01-01', valores: { a_vista: 10, '6x': null, '2x': 0 } })
    expect(parsed).toEqual({ uf: 'PR', vigenteDesde: '2099-01-01', valores: { a_vista: 10, '2x': 0 } })
  })
})
