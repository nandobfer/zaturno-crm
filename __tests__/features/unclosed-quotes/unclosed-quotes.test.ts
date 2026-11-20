import { describe, expect, it } from 'vitest'
import { reasonKeyOf } from '@/features/unclosed-quotes/constants'
import { unclosedQuoteFilterSchema } from '@/features/unclosed-quotes/schemas'
import { EMPTY_UNCLOSED_PARAMS, unclosedFilterFromParams, unclosedParamsFromFilter } from '@/features/unclosed-quotes/utils/unclosed-params'
import {
  classifyQuote,
  clientExits,
  clientsMatching,
  matchesUnclosedFilter,
  monthOf,
  quotesByLead,
  resolveUnclosedFilter,
  type UnclosedQuote,
  type UnclosedQuoteInput,
} from '@/features/unclosed-quotes/utils/unclosed-quotes'
import { unclosedQuoteSentence, unclosedQuoteText } from '@/features/unclosed-quotes/utils/unclosed-quotes-text'

const NOW = new Date('2026-11-11T15:00:00.000Z')
const TODAY = '2026-11-11'
const ID = (n: number) => String(n).padStart(24, '0')

const input = (patch: Partial<UnclosedQuoteInput> = {}): UnclosedQuoteInput => ({
  quoteId: ID(1),
  leadId: ID(10),
  clientId: ID(100),
  total: 5000,
  productIds: [ID(900)],
  enviadaEm: new Date('2026-09-01T15:00:00.000Z'),
  validaAte: new Date('2026-09-15T15:00:00.000Z'),
  lead: { etapa: 'prospeccao', ultimaMovimentacaoEm: new Date('2026-08-20T15:00:00.000Z'), motivoPerda: null },
  ...patch,
})

const lost = (patch: Partial<UnclosedQuoteInput> = {}, motivo = 'Preço acima do esperado') =>
  classifyQuote(input({ lead: { etapa: 'perdido', ultimaMovimentacaoEm: new Date('2026-09-20T15:00:00.000Z'), motivoPerda: motivo }, ...patch }), NOW)!

const expired = (patch: Partial<UnclosedQuoteInput> = {}) => classifyQuote(input(patch), NOW)!

const filter = (patch: Parameters<typeof resolveUnclosedFilter>[0] = {}) => resolveUnclosedFilter(patch, TODAY)

describe('cotação não fechada: situação (classifyQuote)', () => {
  it('Perdida: lead marcado como Perdido depois do envio, com o motivo do lead', () => {
    const quote = lost()
    expect(quote).toMatchObject({ situacao: 'perdida', motivo: 'preco', motivoTexto: 'Preço acima do esperado' })
  })

  it('Perdido antes do envio não conta (o envio é posterior à perda)', () => {
    const quote = classifyQuote(input({ enviadaEm: new Date('2026-10-01T15:00:00.000Z'), lead: { etapa: 'perdido', ultimaMovimentacaoEm: new Date('2026-09-20T15:00:00.000Z'), motivoPerda: 'Outro' } }), NOW)
    expect(quote).toBeNull()
  })

  it('Vencida: validade passou e o lead segue em andamento; sem motivo', () => {
    for (const etapa of ['prospeccao', 'lead', 'venda_quente'] as const) {
      expect(classifyQuote(input({ lead: { etapa, ultimaMovimentacaoEm: new Date('2026-08-20T15:00:00.000Z'), motivoPerda: null } }), NOW)).toMatchObject({ situacao: 'vencida', motivo: null })
    }
  })

  it('cotação dentro da validade não conta; sem nenhuma validade com o lead em andamento também não', () => {
    expect(classifyQuote(input({ validaAte: new Date('2026-12-01T15:00:00.000Z') }), NOW)).toBeNull()
    expect(classifyQuote(input({ validaAte: null }), NOW)).toBeNull()
  })

  it('sem validade, só conta se o lead for marcado como Perdido', () => {
    expect(lost({ validaAte: null })).toMatchObject({ situacao: 'perdida' })
  })

  it('lead convertido ou em opt-out nunca tem cotação não fechada', () => {
    for (const etapa of ['convertido', 'opt_out'] as const) {
      expect(classifyQuote(input({ lead: { etapa, ultimaMovimentacaoEm: new Date('2026-09-20T15:00:00.000Z'), motivoPerda: null } }), NOW)).toBeNull()
    }
  })
})

describe('cotação não fechada: motivo da perda', () => {
  it('os quatro motivos fixos têm chave; texto livre (o que o diálogo grava no lugar de "Outro") é "outro"', () => {
    expect(reasonKeyOf('Preço acima do esperado')).toBe('preco')
    expect(reasonKeyOf('  comprou de concorrente ')).toBe('concorrente')
    expect(reasonKeyOf('Sem necessidade no momento')).toBe('sem_necessidade')
    expect(reasonKeyOf('Sem retorno do cliente')).toBe('sem_retorno')
    expect(reasonKeyOf('Cliente fechou com o primo')).toBe('outro')
    expect(reasonKeyOf('Outro')).toBe('outro')
    expect(reasonKeyOf(null)).toBe('outro')
  })
})

describe('cotação não fechada: o cliente sai da visão (clientExits)', () => {
  const sent = new Date('2026-09-01T15:00:00.000Z')

  it('converteu uma cotação DEPOIS do envio: sai; antes do envio: continua', () => {
    expect(clientExits(sent, { aceitaEm: new Date('2026-09-10T15:00:00.000Z'), ultimaCompraMes: null })).toBe(true)
    expect(clientExits(sent, { aceitaEm: new Date('2026-08-10T15:00:00.000Z'), ultimaCompraMes: null })).toBe(false)
  })

  it('compra no mesmo mês do envio (mesmo antes do dia do envio) ou depois: sai; mês anterior: continua', () => {
    expect(clientExits(sent, { aceitaEm: null, ultimaCompraMes: '2026-09' })).toBe(true)
    expect(clientExits(sent, { aceitaEm: null, ultimaCompraMes: '2026-10' })).toBe(true)
    expect(clientExits(sent, { aceitaEm: null, ultimaCompraMes: '2026-08' })).toBe(false)
  })

  it('o mês do envio é o de Brasília (envio na madrugada do dia 1º UTC ainda é o mês anterior)', () => {
    expect(monthOf(new Date('2026-10-01T01:30:00.000Z'))).toBe('2026-09')
  })

  it('sem conversão e sem compra (ou sem histórico): continua na visão', () => {
    expect(clientExits(sent, { aceitaEm: null, ultimaCompraMes: null })).toBe(false)
  })
})

describe('cotação não fechada: recortes (matchesUnclosedFilter)', () => {
  it('filtro vazio (ligado sem recortes) traz qualquer cotação não fechada, em qualquer data', () => {
    expect(matchesUnclosedFilter(lost(), filter({ periodo: null }))).toBe(true)
    expect(matchesUnclosedFilter(expired({ enviadaEm: new Date('2020-01-10T15:00:00.000Z') }), filter({}))).toBe(true)
  })

  it('situação: Perdida e/ou Vencida; vazio vale as duas', () => {
    expect(matchesUnclosedFilter(lost(), filter({ situacoes: ['vencida'] }))).toBe(false)
    expect(matchesUnclosedFilter(expired(), filter({ situacoes: ['vencida'] }))).toBe(true)
    expect(matchesUnclosedFilter(expired(), filter({ situacoes: ['perdida'] }))).toBe(false)
    expect(matchesUnclosedFilter(expired(), filter({ situacoes: ['perdida', 'vencida'] }))).toBe(true)
  })

  it('motivo escolhido deixa as Vencidas de fora e casa só as Perdidas do motivo', () => {
    const byPrice = filter({ motivos: ['preco'] })
    expect(matchesUnclosedFilter(lost(), byPrice)).toBe(true)
    expect(matchesUnclosedFilter(lost({}, 'Comprou de concorrente'), byPrice)).toBe(false)
    expect(matchesUnclosedFilter(expired(), byPrice)).toBe(false)
    expect(matchesUnclosedFilter(lost({}, 'Fechou com outro fornecedor'), filter({ motivos: ['outro'] }))).toBe(true)
  })

  it('período relativo é calculado no dia: o mesmo envio entra num dia e sai no outro', () => {
    const quote = lost({ enviadaEm: new Date('2026-08-13T15:00:00.000Z') })
    const last90 = { periodo: { atalho: 'ultimos_90_dias' as const } }
    expect(matchesUnclosedFilter(quote, resolveUnclosedFilter(last90, '2026-11-11'))).toBe(true)
    expect(matchesUnclosedFilter(quote, resolveUnclosedFilter(last90, '2026-11-12'))).toBe(false)
    expect(resolveUnclosedFilter({ periodo: { atalho: 'ultimos_30_dias' } }, TODAY)).toMatchObject({ de: '2026-10-12', ate: TODAY })
    expect(resolveUnclosedFilter({ periodo: { atalho: 'ultimos_60_dias' } }, TODAY)).toMatchObject({ de: '2026-09-12', ate: TODAY })
    expect(resolveUnclosedFilter({ periodo: { atalho: 'ultimos_180_dias' } }, TODAY)).toMatchObject({ de: '2026-05-15', ate: TODAY })
  })

  it('"Entre datas" vale pelos dias de Brasília, extremos inclusos', () => {
    const between = filter({ periodo: { atalho: null, de: '2026-09-01', ate: '2026-09-30' } })
    expect(matchesUnclosedFilter(expired({ enviadaEm: new Date('2026-09-01T03:00:00.000Z') }), between)).toBe(true)
    expect(matchesUnclosedFilter(expired({ enviadaEm: new Date('2026-09-30T23:00:00.000Z') }), between)).toBe(true)
    // 30/09 23:59 em Brasília ainda é setembro; 01/10 00:00 em Brasília já é outubro.
    expect(matchesUnclosedFilter(expired({ enviadaEm: new Date('2026-10-01T02:59:00.000Z') }), between)).toBe(true)
    expect(matchesUnclosedFilter(expired({ enviadaEm: new Date('2026-10-01T03:00:00.000Z') }), between)).toBe(false)
    expect(matchesUnclosedFilter(expired({ enviadaEm: new Date('2026-08-31T20:00:00.000Z') }), between)).toBe(false)
  })

  it('produto: qualquer um dos escolhidos; item antigo sem productId nunca casa, mas a cotação vale nos outros recortes', () => {
    const quote = expired({ productIds: [ID(900), ID(901)] })
    expect(matchesUnclosedFilter(quote, filter({ productIds: [ID(901)] }))).toBe(true)
    expect(matchesUnclosedFilter(quote, filter({ productIds: [ID(902)] }))).toBe(false)
    const legacy = expired({ productIds: [] })
    expect(matchesUnclosedFilter(legacy, filter({ productIds: [ID(900)] }))).toBe(false)
    expect(matchesUnclosedFilter(legacy, filter({ situacoes: ['vencida'] }))).toBe(true)
  })

  it('valor: de/até sobre o total da cotação, extremos inclusos', () => {
    const quote = expired({ total: 10000 })
    expect(matchesUnclosedFilter(quote, filter({ valor: { de: 10000, ate: null } }))).toBe(true)
    expect(matchesUnclosedFilter(quote, filter({ valor: { de: 10000.01, ate: null } }))).toBe(false)
    expect(matchesUnclosedFilter(quote, filter({ valor: { de: null, ate: 9999 } }))).toBe(false)
    expect(matchesUnclosedFilter(quote, filter({ valor: { de: 5000, ate: 10000 } }))).toBe(true)
  })

  it('todos os recortes valem na MESMA cotação (não um em cada)', () => {
    const march = expired({ quoteId: ID(1), productIds: [ID(900)], total: 2000, enviadaEm: new Date('2026-03-10T15:00:00.000Z') })
    const may = lost({ quoteId: ID(2), productIds: [ID(901)], total: 20000, enviadaEm: new Date('2026-05-10T15:00:00.000Z') })
    // Produto X é da cotação de março e valor alto é da de maio: nenhuma cotação atende aos dois.
    const mixed = filter({ productIds: [ID(900)], valor: { de: 10000, ate: null } })
    expect([march, may].some((quote) => matchesUnclosedFilter(quote, mixed))).toBe(false)
  })
})

describe('cotação não fechada: do cliente à lista', () => {
  const quotes = (...items: UnclosedQuote[]) => new Map([[ID(100), items]])

  it('cotou X em março e Y em maio: filtrar por X traz o cliente (qualquer cotação atende)', () => {
    const march = expired({ quoteId: ID(1), productIds: [ID(900)], enviadaEm: new Date('2026-03-10T15:00:00.000Z') })
    const may = expired({ quoteId: ID(2), leadId: ID(11), productIds: [ID(901)], enviadaEm: new Date('2026-05-10T15:00:00.000Z') })
    const byClient = quotes(march, may)
    expect([...clientsMatching(byClient, filter({ productIds: [ID(900)] }))]).toEqual([ID(100)])
    expect([...clientsMatching(byClient, filter({ productIds: [ID(901)] }))]).toEqual([ID(100)])
    expect(clientsMatching(byClient, filter({ productIds: [ID(902)] })).size).toBe(0)
  })

  it('por lead: só as cotações que atendem aos recortes, da mais recente para a mais antiga', () => {
    const older = expired({ quoteId: ID(1), enviadaEm: new Date('2026-08-01T15:00:00.000Z') })
    const newer = expired({ quoteId: ID(2), enviadaEm: new Date('2026-09-01T15:00:00.000Z') })
    const other = expired({ quoteId: ID(3), leadId: ID(11), total: 1 })
    const byLead = quotesByLead(quotes(older, newer, other), filter({ valor: { de: 100, ate: null } }))
    expect(byLead.get(ID(10))!.map((quote) => quote.quoteId)).toEqual([ID(2), ID(1)])
    expect(byLead.has(ID(11))).toBe(false)
  })
})

describe('cotação não fechada: schema e parâmetros', () => {
  it('objeto vazio e os recortes válidos passam; o período "Entre datas" pede as duas datas, De ≤ Até e não no futuro', () => {
    expect(unclosedQuoteFilterSchema.safeParse({}).success).toBe(true)
    expect(unclosedQuoteFilterSchema.safeParse({ periodo: { atalho: 'ultimos_90_dias' }, situacoes: ['perdida'], motivos: ['preco'], valor: { de: 100, ate: null } }).success).toBe(true)
    expect(unclosedQuoteFilterSchema.safeParse({ periodo: { atalho: null, de: '2026-01-01', ate: '2026-02-01' } }).success).toBe(true)
    expect(unclosedQuoteFilterSchema.safeParse({ periodo: { atalho: null, de: '2026-01-01', ate: null } }).success).toBe(false)
    expect(unclosedQuoteFilterSchema.safeParse({ periodo: { atalho: null, de: '2026-03-01', ate: '2026-02-01' } }).success).toBe(false)
    expect(unclosedQuoteFilterSchema.safeParse({ periodo: { atalho: null, de: '2026-01-01', ate: '2999-01-01' } }).success).toBe(false)
  })

  it('recusa atalho, situação, motivo e produto desconhecidos e faixa de valor invertida', () => {
    expect(unclosedQuoteFilterSchema.safeParse({ periodo: { atalho: 'ultimos_7_dias' } }).success).toBe(false)
    expect(unclosedQuoteFilterSchema.safeParse({ situacoes: ['aceita'] }).success).toBe(false)
    expect(unclosedQuoteFilterSchema.safeParse({ motivos: ['Preço acima do esperado'] }).success).toBe(false)
    expect(unclosedQuoteFilterSchema.safeParse({ productIds: ['x'] }).success).toBe(false)
    expect(unclosedQuoteFilterSchema.safeParse({ valor: { de: 500, ate: 100 } }).success).toBe(false)
    // Motivo só vale para Perdida: com só Vencida marcada o filtro seria contraditório (F1).
    expect(unclosedQuoteFilterSchema.safeParse({ situacoes: ['vencida'], motivos: ['preco'] }).success).toBe(false)
    expect(unclosedQuoteFilterSchema.safeParse({ situacoes: ['perdida'], motivos: ['preco'] }).success).toBe(true)
    expect(unclosedQuoteFilterSchema.safeParse({ situacoes: ['perdida', 'vencida'], motivos: ['preco'] }).success).toBe(true)
    expect(unclosedQuoteFilterSchema.safeParse({ situacoes: ['vencida'] }).success).toBe(true)
  })

  it('parâmetros da Lista ⇄ filtro, sem perder recortes; valores padrão voltam vazios (o endereço os omite)', () => {
    const filtro = { periodo: { atalho: null, de: '2026-01-01', ate: '2026-02-01' }, situacoes: ['perdida' as const], motivos: ['preco' as const], productIds: [ID(900)], valor: { de: 100, ate: 900.5 } }
    const params = unclosedParamsFromFilter(filtro)
    expect(params).toEqual({ ncPeriodo: 'entre', ncDe: '2026-01-01', ncAte: '2026-02-01', ncSituacao: ['perdida'], ncMotivo: ['preco'], ncProduto: [ID(900)], ncValorDe: '100', ncValorAte: '900.5' })
    expect(unclosedFilterFromParams(params)).toEqual(filtro)
    expect(unclosedParamsFromFilter({ periodo: { atalho: 'ultimos_60_dias' } })).toMatchObject({ ncPeriodo: 'ultimos_60_dias', ncDe: '', ncAte: '' })
    expect(unclosedFilterFromParams(EMPTY_UNCLOSED_PARAMS)).toEqual({ periodo: null })
    expect(unclosedFilterFromParams({ ncPeriodo: 'lixo', ncSituacao: ['aceita'], ncValorDe: 'abc' })).toEqual({ periodo: null })
  })
})

describe('cotação não fechada: texto do resumo', () => {
  it('formato do exemplo da issue', () => {
    const text = unclosedQuoteSentence({ periodo: { atalho: 'ultimos_90_dias' }, motivos: ['preco'], valor: { de: 10000, ate: null } })
    expect(text).toBe('Cotação não fechada: perdidas por Preço acima do esperado, últimos 90 dias, acima de R$ 10.000,00')
  })

  it('situação, datas, faixa e produtos', () => {
    expect(unclosedQuoteText({})).toBe('perdidas e vencidas')
    expect(unclosedQuoteText({ situacoes: ['vencida'] })).toBe('vencidas')
    expect(unclosedQuoteText({ situacoes: ['perdida'] })).toBe('perdidas')
    expect(unclosedQuoteText({ periodo: { atalho: null, de: '2026-09-01', ate: '2026-09-30' }, valor: { de: 100, ate: 200 } })).toBe('perdidas e vencidas, de 01/09/2026 a 30/09/2026, entre R$ 100,00 e R$ 200,00')
    expect(unclosedQuoteText({ valor: { de: null, ate: 50 } })).toBe('perdidas e vencidas, até R$ 50,00')
    expect(unclosedQuoteText({ motivos: ['preco', 'outro'] })).toBe('perdidas por Preço acima do esperado, Outro')
    expect(unclosedQuoteText({ productIds: [ID(900)] }, (id) => (id === ID(900) ? 'Pneu 295' : undefined))).toBe('perdidas e vencidas, produtos Pneu 295')
    expect(unclosedQuoteText({ productIds: [ID(900), ID(901), ID(902)] })).toBe('perdidas e vencidas, 3 produtos')
  })
})
