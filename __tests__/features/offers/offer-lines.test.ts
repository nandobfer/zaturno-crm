import { describe, expect, it } from 'vitest'
import { itemLines, lineFor, sameLines, storedLines, type OfferLine } from '@/features/offers/lines'
import { conditionValues, lineUfs, offerItemError, offerLineErrors, offerUfPrices } from '@/features/offers/pricing'
import { offerLinesSchema } from '@/features/offers/schemas'
import { conditionTimelines } from '@/features/products/pricing'
import { linesSummary } from '@/features/offers/utils/lines-label'

/** Preço por UF e parcelado na oferta (#267): linhas, regra de qual vale e conferências contra a tabela. */

const today = '2026-11-10'
const novembro = { inicio: '2026-11-09', fim: '2026-11-30' }
/** `toLocaleString` separa o "R$" com espaço não separável. */
const text = (value: string | null) => value?.replace(/ /g, ' ') ?? null
const row = (uf: string, desde: string, valor: number | null) => ({ uf, desde, valor })
const line = (uf: string, desconto: OfferLine['desconto'], condicoes: Record<string, number> = {}): OfferLine => ({ uf, desconto, condicoes })
const fixo = (valor: number) => ({ tipo: 'preco_fixo' as const, valor })
const pct = (valor: number) => ({ tipo: 'percentual' as const, valor })

// Tabela da Black: à vista RS 1.555 e PR 1.600 (as demais UFs usam Todas as UFs, 1.500); 6X por UF.
const avista = [row('*', '2026-11-01', 1500), row('RS', '2026-11-01', 1555), row('PR', '2026-11-01', 1600)]
const tabelas = { '6x': [row('*', '2026-11-01', 270), row('RS', '2026-11-01', 273), row('PR', '2026-11-01', 280)], '2x': [row('*', '2026-11-01', 760)] }
const rotulos = { '6x': '6X', '2x': '2X' }

describe('linhas de preço do produto na oferta', () => {
  it('oferta antiga (só o desconto) vale como a linha "Todas as UFs"; gravação guarda as linhas e o desconto dela', () => {
    expect(itemLines({ desconto: pct(10) })).toEqual([line('*', pct(10))])
    expect(itemLines({ desconto: null, linhas: [line('SP', null, { '6x': 226 }), line('*', pct(5))] }).map((l) => l.uf)).toEqual(['*', 'SP'])
    expect(storedLines([line('PR', fixo(1420))])).toEqual({ desconto: null, linhas: [line('PR', fixo(1420))] })
    expect(storedLines([line('PR', fixo(1420)), line('*', pct(5))]).desconto).toEqual(pct(5))
    expect(sameLines([line('*', pct(5)), line('PR', fixo(1420))], [line('PR', fixo(1420)), line('*', pct(5))])).toBe(true)
    expect(sameLines([line('PR', fixo(1420), { '6x': 255 })], [line('PR', fixo(1420))])).toBe(false)
  })

  it('na venda pela UF vale a linha dela; sem ela, a de Todas as UFs; sem nenhuma, o produto não está na oferta', () => {
    const linhas = [line('*', pct(10)), line('PR', fixo(1420))]
    expect(lineFor(linhas, 'PR')).toEqual(line('PR', fixo(1420)))
    expect(lineFor(linhas, 'SC')).toEqual(line('*', pct(10)))
    expect(lineFor([line('PR', fixo(1420))], 'SC')).toBeNull()
  })

  it('preço à vista por UF numa oferta só: cada UF com a sua linha; sem desconto = preço da tabela', () => {
    const linhas = [line('RS', fixo(1415)), line('PR', fixo(1420)), line('SC', null, { '6x': 250 })]
    const prices = offerUfPrices(avista, ['MG', 'PR', 'RS', 'SC'], linhas, novembro, today)
    // MG não tem linha nem "Todas as UFs": fica de fora; SC só tem parcela: à vista da tabela.
    expect(prices.map((price) => [price.uf, price.precoCheio, price.preco])).toEqual([
      ['SC', 1500, 1500],
      ['RS', 1555, 1415],
      ['PR', 1600, 1420],
    ])
  })

  it('a linha "Todas as UFs" vale nas UFs da oferta sem linha própria', () => {
    const linhas = [line('*', pct(10)), line('PR', fixo(1420))]
    expect(lineUfs(linhas, linhas[0]!, ['PR', 'RS', 'SC'])).toEqual(['RS', 'SC'])
    expect(lineUfs(linhas, linhas[1]!, ['PR', 'RS'])).toEqual(['PR'])
    expect(lineUfs(linhas, linhas[1]!, ['RS'])).toEqual([])
    expect(lineUfs([line('*', pct(10))], line('*', pct(10)), [])).toEqual(['*'])
  })
})

describe('conferência das linhas contra a tabela (mesma regra na tela, planilha e API)', () => {
  it('cada linha vale contra a tabela da PRÓPRIA UF (não o menor entre todas as UFs)', () => {
    // 1.580 cabe no PR (1.600) e seria recusado contra o menor (Todas as UFs, 1.500).
    expect(offerLineErrors(avista, ['PR', 'RS'], [line('PR', fixo(1580)), line('RS', fixo(1500))], novembro, today)).toEqual([null, null])
    expect(text(offerLineErrors(avista, ['PR'], [line('PR', fixo(1610))], novembro, today)[0]!)).toBe('O preço promocional é maior que o preço do produto em PR (R$ 1.600,00, o menor das UFs da oferta na vigência)')
  })

  it('UF sem filial na oferta, linha vazia e valor zero de condição são erro da linha', () => {
    const errors = offerLineErrors(avista, ['RS'], [line('PR', fixo(1400)), line('RS', null), line('*', null, { '6x': 0 })], novembro, today, { tabelas, rotulos })
    expect(errors).toEqual(['A oferta não tem filial nesta UF', 'Informe o desconto do à vista ou o valor de alguma condição', null])
    // A linha "Todas as UFs" não vale em nenhuma UF (RS tem linha própria): não é conferida.
    expect(offerLineErrors(avista, ['SC'], [line('*', null, { '6x': 0 })], novembro, today, { tabelas, rotulos })).toEqual(['6X: informe um valor maior que R$ 0,00'])
  })

  it('parcela digitada vale contra a tabela da condição nas UFs da linha; sem preço na tabela = erro', () => {
    expect(offerLineErrors(avista, ['RS'], [line('RS', fixo(1415), { '6x': 254 })], novembro, today, { tabelas, rotulos })).toEqual([null])
    expect(text(offerLineErrors(avista, ['RS'], [line('RS', null, { '6x': 274 })], novembro, today, { tabelas, rotulos })[0]!)).toBe('6X: o valor (R$ 274,00) é maior que o da tabela em RS (R$ 273,00)')
    expect(offerLineErrors(avista, ['RS'], [line('RS', null, { '3x': 500 })], novembro, today, { tabelas, rotulos: { '3x': '3X' } })).toEqual(['3X: o produto não tem preço nessa condição na tabela'])
  })

  it('o primeiro erro do produto leva a UF na frente; no caso simples a mensagem fica como antes', () => {
    expect(text(offerItemError(avista, ['PR', 'RS'], [line('*', pct(10)), line('PR', fixo(1700))], novembro, today))).toContain('PR: O preço promocional é maior')
    expect(text(offerItemError(avista, [], [line('*', { tipo: 'valor', valor: 1600 })], novembro, today))).toBe('O desconto é maior que o preço do produto')
  })

  it('o schema recusa UF repetida e linha sem nenhum valor', () => {
    const issue = (value: unknown) => {
      const parsed = offerLinesSchema.safeParse(value)
      return parsed.success ? null : parsed.error.issues[0]!.message
    }
    expect(issue([line('PR', fixo(1)), line('PR', pct(1))])).toBe('A mesma UF aparece duas vezes no produto')
    expect(issue([line('PR', null)])).toBe('Informe o desconto do à vista ou o valor de alguma condição')
    expect(issue([line('pr', null, { '6x': 10 })])).toBeNull()
  })
})

describe('parcelado na venda (agente, cotação e proposta)', () => {
  const precos = [
    { uf: '*', vigenteDesde: new Date('2026-11-01T03:00:00Z'), valores: { a_vista: 1500, '6x': 270, '2x': 760 } },
    { uf: 'RS', vigenteDesde: new Date('2026-11-01T03:00:00Z'), valores: { a_vista: 1555, '6x': 273 } },
  ]
  const agora = new Date('2026-11-10T15:00:00Z')

  it('o valor da linha da oferta ou, em branco, o da tabela da UF; condição sem valor fica de fora', () => {
    expect(conditionValues(precos, 'RS', ['2x', '6x'], line('RS', fixo(1415), { '6x': 254 }), agora)).toEqual({ '6x': { valor: 254, oferta: true } })
    expect(conditionValues(precos, 'SC', ['2x', '6x'], null, agora)).toEqual({ '2x': { valor: 760, oferta: false }, '6x': { valor: 270, oferta: false } })
  })

  it('linha do tempo de cada condição além da base, para conferir e mostrar a tabela', () => {
    expect(Object.keys(conditionTimelines(precos, agora)).sort()).toEqual(['2x', '6x'])
  })

  it('resumo das linhas: caso simples como antes; senão UF a UF', () => {
    expect(linesSummary([line('*', pct(10))])).toBe('10% de desconto')
    expect(text(linesSummary([line('*', pct(5)), line('PR', fixo(1420), { '6x': 255 })], rotulos))).toBe('Todas as UFs: à vista 5% · PR: à vista R$ 1.420,00, 6X R$ 255,00')
  })
})
