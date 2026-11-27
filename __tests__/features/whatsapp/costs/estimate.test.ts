import { describe, expect, it } from 'vitest'
import { freeTierAt, priceAt, pricingCategories } from '@/features/whatsapp/costs/categories'
import { estimateCost, type SentGroup } from '@/features/whatsapp/costs/estimate'

const entry = (item: string, valor: number | null, vigenteDesde: string, createdAt = vigenteDesde) => ({ item, valor, vigenteDesde: new Date(`${vigenteDesde}T03:00:00.000Z`), createdAt: new Date(`${createdAt}T12:00:00.000Z`) })

const group = (over: Partial<SentGroup> = {}): SentGroup => ({
  origem: 'campanha',
  whatsappNumberId: 'n1',
  phoneNumberId: 'p1',
  template: true,
  templateCategoria: 'MARKETING',
  registrada: true,
  categoria: 'MARKETING',
  cobravel: true,
  entregue: true,
  dia: '2026-11-10',
  total: 1,
  ...over,
})

describe('preços com histórico (priceAt)', () => {
  const entries = [entry('MARKETING', 0.35, '2026-01-01'), entry('MARKETING', 0.4, '2026-11-15'), entry('MARKETING', 0.45, '2026-11-15', '2026-11-16'), entry('UTILITY', 0, '2026-01-01'), entry('SERVICE', null, '2026-01-01')]

  it('vale a vigência mais recente até a data; empate de vigência vale a criada por último', () => {
    expect(priceAt(entries, 'MARKETING', new Date('2026-11-14T12:00:00Z'))).toBe(350_000)
    expect(priceAt(entries, 'MARKETING', new Date('2026-11-15T12:00:00Z'))).toBe(450_000)
  })

  it('0 é preço válido; vazio ou sem entrada é "sem preço"', () => {
    expect(priceAt(entries, 'UTILITY', new Date('2026-11-15T12:00:00Z'))).toBe(0)
    expect(priceAt(entries, 'SERVICE', new Date('2026-11-15T12:00:00Z'))).toBeNull()
    expect(priceAt(entries, 'AUTHENTICATION', new Date('2026-11-15T12:00:00Z'))).toBeNull()
    expect(priceAt(entries, 'MARKETING', new Date('2025-12-31T12:00:00Z'))).toBeNull()
  })

  it('franquia padrão de 1.000 sem entrada; categorias desconhecidas entram depois das conhecidas', () => {
    expect(freeTierAt([], new Date())).toBe(1000)
    expect(freeTierAt([entry('franquia_servico', 500, '2026-01-01')], new Date('2026-11-01T12:00:00Z'))).toBe(500)
    expect(pricingCategories(['marketing', 'NOVA_CATEGORIA'])).toEqual(['MARKETING', 'MARKETING_LITE', 'UTILITY', 'AUTHENTICATION', 'AUTHENTICATION_INTERNATIONAL', 'SERVICE', 'REFERRAL_CONVERSION', 'NOVA_CATEGORIA'])
  })
})

describe('custo estimado (estimateCost)', () => {
  const entries = [entry('MARKETING', 0.35, '2026-01-01'), entry('MARKETING', 0.4, '2026-11-15'), entry('UTILITY', 0.05, '2026-01-01'), entry('SERVICE', 0.03, '2026-01-01'), entry('franquia_servico', 2, '2026-01-01')]

  it('preço pela vigência do dia do envio (troca no meio do período), em micro-reais sem erro de ponto flutuante', () => {
    const result = estimateCost([group({ dia: '2026-11-14', total: 3 }), group({ dia: '2026-11-16', total: 2 })], { entries })
    expect(result.totalMicros).toBe(3 * 350_000 + 2 * 400_000)
    expect(result.porOrigem.find((row) => row.origem === 'campanha')).toMatchObject({ mensagens: 5, micros: 1_850_000 })
    expect(result.porNumero).toEqual({ n1: 1_850_000 })
  })

  it('mensagens que a Meta marcou como não cobráveis aparecem como gratuitas (R$ 0), nunca somem', () => {
    const result = estimateCost([group({ cobravel: false, categoria: 'SERVICE', template: false, origem: 'manual', total: 4 })], { entries })
    expect(result).toMatchObject({ totalMicros: 0, gratuitas: 4, cobraveis: 0 })
    expect(result.porCategoria).toEqual([{ chave: 'GRATUITAS', mensagens: 4, micros: 0 }])
    expect(result.porOrigem.find((row) => row.origem === 'manual')).toMatchObject({ gratuitas: 4, mensagens: 0 })
  })

  it('categoria sem preço vai para "Sem preço" e torna o total parcial; categoria desconhecida também', () => {
    const result = estimateCost([group({ categoria: 'AUTHENTICATION', total: 2 }), group({ categoria: 'NOVA', total: 1 })], { entries })
    expect(result.semPreco).toBe(3)
    expect(result.totalMicros).toBe(0)
    expect(result.porCategoria).toEqual([{ chave: 'SEM_PRECO', mensagens: 3, micros: 0 }])
  })

  it('sem cobrança informada: template usa a categoria do template; só entregues/lidas contam', () => {
    const result = estimateCost([group({ registrada: false, categoria: null, cobravel: null, templateCategoria: 'UTILITY', total: 3 }), group({ registrada: false, categoria: null, cobravel: null, entregue: false, total: 9 })], { entries })
    expect(result.totalMicros).toBe(150_000)
    expect(result.porCategoria).toEqual([{ chave: 'NAO_INFORMADA', mensagens: 3, micros: 150_000 }])
  })

  it('texto livre sem cobrança informada usa a franquia do número no mês, compartilhada entre empresas', () => {
    const service = (dia: string, total: number) => group({ registrada: false, categoria: null, cobravel: null, template: false, templateCategoria: null, origem: 'agente', dia, total })
    // Outra empresa já usou 1 das 2 mensagens grátis do número neste mês.
    const result = estimateCost([service('2026-11-10', 3)], { entries, serviceUsedBefore: () => 1 })
    expect(result).toMatchObject({ aConfirmar: 1, gratuitas: 0, cobraveis: 2, totalMicros: 60_000 })
    // Sem uso anterior, as 2 primeiras do mês são grátis, e a franquia é consumida em ordem entre os grupos do dia.
    const fresh = estimateCost([service('2026-11-10', 1), service('2026-11-10', 2)], { entries })
    expect(fresh).toMatchObject({ aConfirmar: 2, gratuitas: 0, cobraveis: 1, totalMicros: 30_000 })
  })

  it('ZC-62: 1 Marketing cobrável + 24 textos sem pricing — as 24 ficam "A confirmar pela Meta", não como gratuitas', () => {
    const pending = group({ registrada: false, categoria: null, cobravel: null, template: false, templateCategoria: null, origem: 'agente', total: 24 })
    const result = estimateCost([group({ origem: 'manual', total: 1 }), pending], { entries: [entry('MARKETING', 0.3217, '2026-01-01'), entry('SERVICE', 0.035, '2026-01-01')] })
    expect(result).toMatchObject({ totalMicros: 321_700, cobraveis: 1, gratuitas: 0, aConfirmar: 24 })
    expect(result.porCategoria).toEqual([{ chave: 'MARKETING', mensagens: 1, micros: 321_700 }, { chave: 'A_CONFIRMAR', mensagens: 24, micros: 0 }])
    expect(result.porOrigem.find((row) => row.origem === 'agente')).toMatchObject({ aConfirmar: 24, gratuitas: 0, mensagens: 0 })
  })

  it('ZC-62: com o pricing informado (não cobrável) a mensagem continua em "Gratuitas"', () => {
    const result = estimateCost([group({ template: false, categoria: 'SERVICE', cobravel: false, total: 24 })], { entries })
    expect(result).toMatchObject({ gratuitas: 24, aConfirmar: 0 })
  })

  it('consumo por origem sempre traz as 5 linhas', () => {
    expect(estimateCost([], { entries }).porOrigem.map((row) => row.origem)).toEqual(['campanha', 'agente', 'manual', 'automatico', 'outros'])
  })
})
