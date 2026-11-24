import { describe, expect, it } from 'vitest'
import { ACTIVE_PRICE_MESSAGE, activeBasePriceIssue, isSellablePrice, PRICE_POSITIVE_MESSAGE, priceValuesRule } from '@/features/products/price-rules'
import { productInputSchema, productPriceInputSchema } from '@/features/products/schemas'
import { FREE_PRICE_LABEL, formatUnitPrice } from '@/features/products/price-label'

const product = (over: Record<string, unknown> = {}) => ({ sku: 'QA-0001', nome: 'Produto QA', descricao: '', categoria: '', unidade: 'un', preco: 0, ativo: true, ...over })
const issues = (result: { success: boolean; error?: { issues: Array<{ path: PropertyKey[]; message: string }> } }) => (result.success ? [] : result.error!.issues.map((issue) => [issue.path.join('.'), issue.message]))

describe('produto grátis: R$ 0,00 é preço (ZC-35)', () => {
  it('produto ativo com R$ 0,00 não tem erro; sem preço continua recusado com a mensagem clara', () => {
    expect(activeBasePriceIssue(true, 0)).toBeNull()
    expect(activeBasePriceIssue(true, null)).toBe(ACTIVE_PRICE_MESSAGE)
    expect(activeBasePriceIssue(true, undefined)).toBe('Informe o preço do produto ativo (R$ 0,00 = grátis)')
    expect(activeBasePriceIssue(true, 0.01)).toBeNull()
    expect(activeBasePriceIssue(false, null)).toBeNull()
    expect(isSellablePrice(0)).toBe(true)
    expect(isSellablePrice(null)).toBe(false)
    expect(isSellablePrice(-1)).toBe(false)
    expect(isSellablePrice(10)).toBe(true)
  })

  it('critérios 1 e 2: o schema do produto (tela e API) aceita o ativo com R$ 0,00; nulo e negativo são recusados', () => {
    expect(productInputSchema.safeParse(product()).success).toBe(true)
    expect(productInputSchema.safeParse(product({ ativo: false })).success).toBe(true)
    expect(productInputSchema.safeParse(product({ preco: 10 })).success).toBe(true)
    expect(issues(productInputSchema.safeParse(product({ preco: null })))).toEqual([['preco', ACTIVE_PRICE_MESSAGE]])
    // Inativo sem preço (null) é aceito: o servidor não grava preço (não vira grátis).
    expect(productInputSchema.safeParse(product({ preco: null, ativo: false })).success).toBe(true)
    expect(issues(productInputSchema.safeParse(product({ preco: undefined })))).toEqual([['preco', 'Informe o preço']])
    expect(issues(productInputSchema.safeParse(product({ preco: -1, ativo: false })))).toEqual([['preco', 'O preço não pode ser negativo']])
  })

  it('aba Preços do ativo: à vista 0 = grátis; 0 nas demais condições continua recusado (#54); vazio = sem preço', () => {
    expect(priceValuesRule({ a_vista: 0 }, true)).toEqual({ valores: { a_vista: 0 } })
    expect(priceValuesRule({ a_vista: 0, '6x': 10 }, true)).toEqual({ valores: { a_vista: 0, '6x': 10 } })
    expect(priceValuesRule({ a_vista: 100, '6x': 0 }, true)).toEqual({ erro: PRICE_POSITIVE_MESSAGE, chave: '6x' })
    expect(priceValuesRule({ a_vista: 100, '6x': null, '2x': undefined }, true)).toEqual({ valores: { a_vista: 100 } })
  })

  it('preço unitário 0 aparece "Grátis"; os demais em reais', () => {
    expect(formatUnitPrice(0)).toBe(FREE_PRICE_LABEL)
    expect(FREE_PRICE_LABEL).toBe('Grátis')
    expect(formatUnitPrice(10).replace(/\s/g, ' ')).toBe('R$ 10,00')
  })

  it('produto inativo: à vista 0 fica, 0 nas demais condições sai (sem preço)', () => {
    expect(priceValuesRule({ a_vista: 0, '6x': 0, '2x': 50 }, false)).toEqual({ valores: { a_vista: 0, '2x': 50 } })
  })

  it('o schema da aba Preços aceita vazio (null) e deixa o 0 para a regra do produto', () => {
    const parsed = productPriceInputSchema.parse({ uf: 'pr', vigenteDesde: '2099-01-01', valores: { a_vista: 10, '6x': null, '2x': 0 } })
    expect(parsed).toEqual({ uf: 'PR', vigenteDesde: '2099-01-01', valores: { a_vista: 10, '2x': 0 } })
  })
})
