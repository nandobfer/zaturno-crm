import { describe, expect, it } from 'vitest'
import { discountError, type Discount } from '@/features/offers/constants'
import { firstChange, groupUfPrices, hasSellableFinalPrice, offerDiscountError, offerItemErrors, offerUfPrices, priceInUf } from '@/features/offers/pricing'
import { discountSchema } from '@/features/offers/schemas'
import { basePriceTimeline } from '@/features/products/pricing'

const day = (value: string) => new Date(`${value}T00:00:00.000-03:00`)
const today = '2026-10-15'
/** `toLocaleString` separa o "R$" com espaço não separável. */
const text = (value: string | null) => value?.replace(/ /g, ' ') ?? null
const row = (uf: string, desde: string, valor: number | null) => ({ uf, desde, valor })
const pct = (valor: number) => ({ tipo: 'percentual' as const, valor })
/** Linha "Todas as UFs" só com o desconto do à vista (o caso de antes das linhas, #267). */
const L = (desconto: Discount) => [{ uf: '*', desconto, condicoes: {} }]
/** Oferta de 15/10 a 14/11. */
const outubro = { inicio: '2026-10-15', fim: '2026-11-14' }

describe('basePriceTimeline (preço base por UF: vigente e agendados)', () => {
  it('a linha vigente de cada UF e as agendadas; as antigas saem; linha sem a condição base = sem preço', () => {
    const precos = [
      { uf: '*', vigenteDesde: day('2026-01-01'), valores: { a_vista: 90 } },
      { uf: '*', vigenteDesde: day('2026-10-01'), valores: { a_vista: 100 } },
      { uf: 'RS', vigenteDesde: day('2026-11-01'), valores: { a_vista: 120 } },
      { uf: 'SC', vigenteDesde: day('2026-10-01'), valores: { '2x': 60 } },
    ]
    expect(basePriceTimeline(precos, day('2026-10-15'))).toEqual([row('*', '2026-10-01', 100), row('SC', '2026-10-01', null), row('RS', '2026-11-01', 120)])
  })
})

describe('preço da oferta por UF na vigência', () => {
  // Hoje: Todas as UFs 1.500, PR 1.595, SC 1.420; em 01/11 entram RS 1.555 e SP 1.525 (tabela importada).
  const rows = [row('*', '2026-10-15', 1500), row('PR', '2026-10-15', 1595), row('SC', '2026-10-15', 1420), row('RS', '2026-11-01', 1555), row('SP', '2026-11-01', 1525)]

  it('UF sem linha própria usa Todas as UFs; linha própria sem preço fica sem preço', () => {
    expect(priceInUf(rows, 'MG', today)).toBe(1500)
    expect(priceInUf(rows, 'RS', '2026-11-01')).toBe(1555)
    expect(priceInUf([row('*', '2026-01-01', 100), row('SC', '2026-01-01', null)], 'SC', today)).toBeNull()
  })

  it('preço de hoje por UF e as mudanças agendadas dentro da vigência; "Demais UFs" agrupadas', () => {
    const prices = offerUfPrices(rows, ['GO', 'MG', 'PR', 'RS', 'SC', 'SP'], L(pct(10)), outubro, today)
    expect(prices.map((price) => [price.uf, price.preco, price.mudancas.map((point) => `${point.desde}=${point.preco}`).join()])).toEqual([
      ['SC', 1278, ''],
      ['GO', 1350, ''],
      ['MG', 1350, ''],
      ['RS', 1350, '2026-11-01=1399.5'],
      ['SP', 1350, '2026-11-01=1372.5'],
      ['PR', 1435.5, ''],
    ])
    const groups = groupUfPrices(prices)
    expect(groups.map((group) => [group.ufs.join(), group.propria])).toEqual([
      ['SC', true],
      ['GO,MG', false],
      ['RS', true],
      ['SP', true],
      ['PR', true],
    ])
    expect(firstChange(prices)).toBe('2026-11-01')
    // Oferta que termina antes de 01/11: nenhuma mudança.
    expect(firstChange(offerUfPrices(rows, ['RS'], L(pct(10)), { inicio: '2026-10-15', fim: '2026-10-31' }, today))).toBeNull()
  })

  it('preço promocional igual em todas as UFs: um grupo só e sem "preço muda" (só o cheio muda)', () => {
    const prices = offerUfPrices(rows, ['GO', 'PR', 'RS', 'SC', 'SP'], L({ tipo: 'preco_fixo', valor: 1400 }), outubro, today)
    const groups = groupUfPrices(prices)
    expect(groups).toHaveLength(1)
    expect(groups[0]).toMatchObject({ preco: 1400, cheioMin: 1420, cheioMax: 1595, mudancas: [] })
    expect(firstChange(prices)).toBeNull()
    // A validação ainda enxerga o cheio que muda.
    expect(prices.find((price) => price.uf === 'RS')!.mudancas).toEqual([{ desde: '2026-11-01', precoCheio: 1555, preco: 1400 }])
  })

  it('oferta que começa no futuro mostra o preço do dia em que começa', () => {
    const [rs] = offerUfPrices(rows, ['RS'], L(pct(0)), { inicio: '2026-11-01', fim: null }, today)
    expect(rs).toMatchObject({ uf: 'RS', precoCheio: 1555, mudancas: [] })
  })

  it('desconto em R$ e preço promocional valem contra o MENOR preço das UFs em toda a vigência', () => {
    const ufs = ['PR', 'RS']
    // Hoje: PR 1.595 e RS 1.500 (Todas as UFs) → o menor é o RS de hoje.
    expect(text(offerDiscountError(rows, ufs, { tipo: 'preco_fixo', valor: 1510 }, outubro, today))).toBe(
      'O preço promocional é maior que o preço do produto em RS (R$ 1.500,00, o menor das UFs da oferta na vigência)',
    )
    expect(offerDiscountError(rows, ufs, { tipo: 'valor', valor: 1499.99 }, outubro, today)).toBeNull()
    // Desconto igual ao menor preço zera o preço final: vale como brinde (ZC-35); acima dele, erro.
    expect(offerDiscountError(rows, ufs, { tipo: 'valor', valor: 1500 }, outubro, today)).toBeNull()
    expect(text(offerDiscountError(rows, ufs, { tipo: 'valor', valor: 1500.01 }, outubro, today))).toBe(
      'O desconto é maior que o preço do produto em RS (R$ 1.500,00, o menor das UFs da oferta na vigência)',
    )
    // Preço que CAI dentro da vigência: o promocional precisa caber também depois da queda.
    const queda = [row('*', '2026-10-15', 1500), row('SC', '2026-11-01', 1380)]
    expect(text(offerDiscountError(queda, ['SC'], { tipo: 'preco_fixo', valor: 1400 }, outubro, today))).toBe(
      'O preço promocional é maior que o preço do produto em SC a partir de 01/11 (R$ 1.380,00, o menor das UFs da oferta na vigência)',
    )
    expect(offerDiscountError(queda, ['SC'], { tipo: 'preco_fixo', valor: 1400 }, { inicio: '2026-10-15', fim: '2026-10-31' }, today)).toBeNull()
    expect(offerDiscountError([row('*', '2026-01-01', 100), row('SC', '2026-01-01', null)], ['SC'], pct(10), outubro, today)).toBe('O produto não tem preço nas UFs das filiais da oferta')
    expect(offerDiscountError([row('*', '2026-01-01', 100)], [], { tipo: 'valor', valor: 150 }, outubro, today)).toBe('O desconto é maior que o preço do produto')
    expect(discountError(100, { tipo: 'preco_fixo', valor: 100 })).toBeNull()
  })
})

describe('preço final R$ 0,00 na oferta = brinde (ZC-35)', () => {
  it('100%, desconto em R$ igual ao preço e promocional 0 valem; desconto acima do preço continua erro', () => {
    expect(discountError(100, pct(100))).toBeNull()
    expect(discountError(100, { tipo: 'valor', valor: 100 })).toBeNull()
    expect(discountError(100, { tipo: 'preco_fixo', valor: 0 })).toBeNull()
    expect(discountError(100, { tipo: 'valor', valor: 100.01 })).toBe('O desconto é maior que o preço do produto')
    expect(discountError(100, { tipo: 'preco_fixo', valor: 100.01 })).toBe('O preço promocional é maior que o preço do produto')
  })

  it('já existia: desconto zero (preço cheio) e descontos que deixam preço continuam valendo', () => {
    expect(discountError(100, pct(0))).toBeNull()
    expect(discountError(100, { tipo: 'valor', valor: 0 })).toBeNull()
    expect(discountError(100, pct(99.9))).toBeNull()
    expect(discountError(100, { tipo: 'preco_fixo', valor: 0.01 })).toBeNull()
    expect(discountError(100, pct(101))).toBe('O desconto em % deve estar entre 0 e 100')
  })

  it('produto grátis (R$ 0,00) entra na oferta sem erro; sem preço nas UFs continua erro', () => {
    expect(discountError(0, pct(0))).toBeNull()
    expect(offerDiscountError([row('*', '2026-01-01', 0)], [], pct(0), outubro, today)).toBeNull()
    expect(offerDiscountError([row('*', '2026-01-01', 0)], [], { tipo: 'valor', valor: 1 }, outubro, today)).toBe('O desconto é maior que o preço do produto')
    expect(offerDiscountError([row('*', '2026-01-01', null)], [], pct(0), outubro, today)).toBe('O produto não tem preço nas UFs das filiais da oferta')
  })

  it('o schema do desconto aceita 100% e promocional 0; acima de 100% continua erro', () => {
    const message = (input: unknown) => {
      const parsed = discountSchema.safeParse(input)
      return parsed.success ? null : parsed.error.issues[0]!.message
    }
    expect(message(pct(100))).toBeNull()
    expect(message({ tipo: 'preco_fixo', valor: 0 })).toBeNull()
    expect(message(pct(0))).toBeNull()
    expect(message(pct(100.1))).toBe('O desconto em % deve estar entre 0 e 100')
  })

  it('a tela não salva: o erro de cada item vem pelo índice; item sem dados do produto fica para o servidor', () => {
    const products = { a: { precosBase: [row('*', '2026-01-01', 100)] }, b: { precosBase: [row('*', '2026-01-01', 0)] } }
    const errors = offerItemErrors(
      [
        { productId: 'a', linhas: L(pct(10)) },
        { productId: 'a', linhas: L({ tipo: 'valor', valor: 100 }) },
        { productId: 'a', linhas: L({ tipo: 'valor', valor: 101 }) },
        { productId: 'b', linhas: L(pct(0)) },
        { productId: 'x', linhas: L(pct(100)) },
      ],
      products,
      [],
      outubro,
      today,
    )
    expect([...errors]).toEqual([[2, ['O desconto é maior que o preço do produto']]])
  })

  it('campanha: entra o produto com preço final em alguma UF, R$ 0,00 inclusive; sem preço fica de fora', () => {
    expect(hasSellableFinalPrice([row('*', '2026-01-01', 100)], [], L(pct(10)), outubro, today)).toBe(true)
    expect(hasSellableFinalPrice([row('*', '2026-01-01', 0)], [], L(pct(0)), outubro, today)).toBe(true)
    expect(hasSellableFinalPrice([row('*', '2026-01-01', 100)], [], L({ tipo: 'valor', valor: 100 }), outubro, today)).toBe(true)
    expect(hasSellableFinalPrice([row('*', '2026-01-01', null)], [], L(pct(0)), outubro, today)).toBe(false)
  })
})
