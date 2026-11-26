import { describe, expect, it } from 'vitest'
import { evaluateAudience, type AudienceClient } from '@/features/campaigns/utils/audience'
import { purchaseMonths, purchasePeriodIssues, purchasePeriodSentence, resolveShortcut, withResolvedDates } from '@/features/campaigns/utils/purchase-period'
import { activeFilterKeys, groupSummary, noPurchaseConflict, removeFilter, revenueSummary } from '@/features/campaigns/utils/segment-filters'
import { matchesPurchaseRule, resolvePurchaseRules } from '@/features/purchase-history/utils/purchase-rules'
import { purchaseRuleSummary } from '@/features/campaigns/utils/segment-summary'

const client = (id: string, extra: Partial<AudienceClient> = {}): AudienceClient => ({
  id,
  filialId: 'f1',
  cidade: 'Cascavel',
  uf: 'PR',
  optOut: false,
  contatos: [{ id: `c-${id}`, whatsappValido: true }],
  etapa: null,
  interesse: null,
  campanhas: [],
  situacaoCompra: 'ativo',
  frequencia12m: null,
  frequencia24m: null,
  vendedorId: 'v1',
  faturamento12m: 50_000,
  ultimaCompra: '2026-09-15',
  ...extra,
})

describe('público com os filtros do #197', () => {
  const base = [
    client('a'),
    client('b', { situacaoCompra: 'inativo', vendedorId: 'v2', faturamento12m: 150_000, ultimaCompra: '2025-06-01' }),
    client('c', { situacaoCompra: 'inativo', vendedorId: null, faturamento12m: 0, ultimaCompra: '2025-01-10', uf: 'SC' }),
    client('d', { situacaoCompra: 'sem_compra', vendedorId: null, faturamento12m: null, ultimaCompra: null }),
  ]

  it('quantos clientes cada filtro tira = público sem o filtro − público com todos', () => {
    const result = evaluateAudience(base, { filiais: 'todas', filtros: { situacaoCompra: ['inativo'], ufs: ['PR'] } })
    expect(result.incluidos.map((item) => item.id)).toEqual(['b'])
    // Sem "Situação": a, b, d (PR) → tira 2. Sem "UF": b, c (inativos) → tira 1 (c).
    expect(result.porFiltro).toEqual({ situacaoCompra: 2, ufs: 1 })
  })

  it('público por situação e o que cada opção da situação traria com os demais filtros', () => {
    const result = evaluateAudience(base, { filiais: 'todas', filtros: { situacaoCompra: ['inativo'], ufs: ['PR'] } })
    expect(result.porSituacao).toEqual({ ativo: 0, em_risco: 0, inativo: 1, sem_compra: 0 })
    expect(result.situacaoOpcoes).toEqual({ ativo: 1, em_risco: 0, inativo: 1, sem_compra: 1 })
  })

  it('faturamento de 12 meses: De/Até; sem faturamento (zero ou não calculado) nunca entra', () => {
    expect(evaluateAudience(base, { filiais: 'todas', filtros: { faturamento12m: { de: 100_000, ate: null } } }).incluidos.map((item) => item.id)).toEqual(['b'])
    expect(evaluateAudience(base, { filiais: 'todas', filtros: { faturamento12m: { de: null, ate: 60_000 } } }).incluidos.map((item) => item.id)).toEqual(['a'])
  })

  it('vendedor: nenhum marcado = todos; Bolsão desmarcado tira os sem vendedor; contagem por vendedor', () => {
    expect(evaluateAudience(base, { filiais: 'todas', filtros: { carteira: { vendedores: ['v2'], incluirBolsao: true } } }).incluidos.map((item) => item.id)).toEqual(['b', 'c', 'd'])
    const semBolsao = evaluateAudience(base, { filiais: 'todas', filtros: { carteira: { vendedores: [], incluirBolsao: false } } })
    expect(semBolsao.incluidos.map((item) => item.id)).toEqual(['a', 'b'])
    expect(Object.fromEntries(semBolsao.porVendedor)).toEqual({ v1: 1, v2: 1, null: 2 })
  })

  it('"Sem compra desde" e "Última compra entre" usam a última compra; quem nunca comprou fica fora', () => {
    expect(evaluateAudience(base, { filiais: 'todas', filtros: { periodoCompra: { modo: 'sem_compra_desde', de: '2025-07-01' } } }).incluidos.map((item) => item.id)).toEqual(['b', 'c'])
    expect(evaluateAudience(base, { filiais: 'todas', filtros: { periodoCompra: { modo: 'ultima_compra_entre', de: '2025-01-01', ate: '2025-06-30' } } }).incluidos.map((item) => item.id)).toEqual(['b', 'c'])
  })

  it('"Comprou entre" vale o que o serviço resolveu (`comprouNoPeriodo`)', () => {
    const clients = [client('a', { comprouNoPeriodo: true }), client('b', { comprouNoPeriodo: false })]
    expect(evaluateAudience(clients, { filiais: 'todas', filtros: { periodoCompra: { modo: 'comprou_entre', de: '2025-10-01', ate: '2025-10-31' } } }).incluidos.map((item) => item.id)).toEqual(['a'])
  })

  it('tirado à mão: sai do público como último motivo da régua, mas continua na lista do público', () => {
    const result = evaluateAudience(base, { filiais: 'todas', filtros: {}, excluidos: ['a', 'x'] })
    expect(result.incluidos.map((item) => item.id)).toEqual(['b', 'c', 'd'])
    expect(result.exclusoes.tiradosMao).toBe(1)
    expect(result.elegiveis.map((item) => item.id)).toEqual(['a', 'b', 'c', 'd'])
    // Tirado que deixa de atender aos filtros só não aparece (conta como fora dos filtros).
    const fora = evaluateAudience(base, { filiais: 'todas', filtros: { situacaoCompra: ['inativo'] }, excluidos: ['a'] })
    expect(fora.exclusoes).toMatchObject({ foraFiltros: 2, tiradosMao: 0 })
    expect(fora.elegiveis.map((item) => item.id)).toEqual(['b', 'c'])
  })
})

describe('período de compra', () => {
  it('atalhos: "Mesmo mês do ano passado" em outubro de 2026 = 01/10/2025 a 31/10/2025; "Há mais de 90 dias" é só a data', () => {
    expect(resolveShortcut('mesmo_mes_ano_passado', '2026-10-29')).toEqual({ de: '2025-10-01', ate: '2025-10-31' })
    expect(resolveShortcut('ultimos_90_dias', '2026-10-29')).toEqual({ de: '2026-07-31', ate: '2026-10-29' })
    expect(withResolvedDates({ modo: 'sem_compra_desde', atalho: 'mais_90_dias' }, '2026-10-29')).toMatchObject({ de: '2026-07-31', ate: null })
  })

  it('validações: De ≤ Até, Até ≤ hoje; data gravada com mais de 24 meses continua válida', () => {
    const today = '2026-10-29'
    expect(purchasePeriodIssues({ modo: 'comprou_entre', de: '2026-09-01', ate: '2026-08-01' }, today)).toEqual([{ field: 'ate', message: 'De não pode ser depois de Até' }])
    expect(purchasePeriodIssues({ modo: 'ultima_compra_entre', de: '2026-09-01', ate: '2026-11-01' }, today)).toEqual([{ field: 'ate', message: 'Até não pode ser depois de hoje' }])
    expect(purchasePeriodIssues({ modo: 'sem_compra_desde', de: '2024-10-01' }, today)).toEqual([])
    expect(purchasePeriodIssues({ modo: 'sem_compra_desde', de: '2026-01-01' }, today)).toEqual([])
  })

  it('"Comprou entre" conta os meses inteiros (o histórico é mensal) e a frase mostra o intervalo efetivo', () => {
    expect(purchaseMonths({ de: '2025-10-15', ate: '2026-01-10' })).toEqual({ de: '2025-10', ate: '2026-01' })
    expect(purchasePeriodSentence({ modo: 'comprou_entre', de: '2025-10-15', ate: '2026-01-10' })).toBe('Entra quem fez ao menos uma compra entre as datas. Conta as compras de out/2025 a jan/2026 (o histórico é mensal).')
    expect(purchasePeriodSentence({ modo: 'sem_compra_desde', de: '2026-08-01' })).toBe('Entra quem já comprou, mas não compra desde 01/08/2026.')
  })
})

describe('compra de produtos por categoria', () => {
  it('vale qualquer produto da categoria e a mínima é a soma da categoria', () => {
    const [rule] = resolvePurchaseRules([{ tipo: 'comprou', produtos: { categorias: ['Pneus de carga'] }, periodoMeses: 6, quantidadeMinima: 10 }], [], new Map([['Pneus de carga', ['p1', 'p2']]]))
    expect(rule).toMatchObject({ productIds: ['p1', 'p2'], soma: true, quantidadeMinima: 10 })
    expect(matchesPurchaseRule({ 6: { p1: 6, p2: 4 } }, rule!)).toBe(true)
    expect(matchesPurchaseRule({ 6: { p1: 6, p2: 3 } }, rule!)).toBe(false)
  })

  it('resumo descreve a categoria', () => {
    expect(purchaseRuleSummary({ tipo: 'comprou', produtos: { categorias: ['Pneus de carga'] }, periodoMeses: 6, quantidadeMinima: 10 })).toBe('Comprou Pneus de carga em 6 meses (mín. 10 na categoria)')
    expect(purchaseRuleSummary({ tipo: 'nao_comprou', produtos: { categorias: ['Pneus agrícolas'] }, periodoMeses: 12 })).toBe('Não comprou Pneus agrícolas em 12 meses')
  })
})

describe('filtros preenchidos, grupos e remoção', () => {
  const filtros = {
    situacaoCompra: ['inativo' as const],
    periodoCompra: { modo: 'sem_compra_desde' as const, de: '2026-08-01' },
    compraProdutos: [
      { tipo: 'comprou' as const, produtos: { categorias: ['A'] }, periodoMeses: 6 as const },
      { tipo: 'nao_comprou' as const, produtos: { categorias: ['B'] }, periodoMeses: 12 as const },
    ],
    carteira: { vendedores: [], incluirBolsao: true },
  }

  it('cada regra de compra é um filtro; carteira sem restrição não conta', () => {
    expect(activeFilterKeys(filtros)).toEqual(['situacaoCompra', 'periodoCompra', 'compraProdutos:0', 'compraProdutos:1'])
  })

  it('o X tira só aquele filtro (na regra de compra, só aquela regra)', () => {
    expect(removeFilter(filtros, 'compraProdutos:0').compraProdutos).toEqual([filtros.compraProdutos[1]])
    expect(removeFilter(filtros, 'situacaoCompra').situacaoCompra).toBeUndefined()
  })

  it('resumo do grupo fechado e o padrão da Localização', () => {
    expect(groupSummary({ situacaoCompra: ['inativo'], periodoCompra: { modo: 'sem_compra_desde', de: '2026-08-01' } }, 'compra')).toEqual({ text: 'Inativo · Sem compra desde 01/08/2026', count: 2 })
    expect(groupSummary({}, 'localizacao', { filiais: 'Todas as filiais' })).toEqual({ text: 'Todas as filiais · qualquer UF e cidade', count: 0 })
    expect(revenueSummary({ de: 100_000, ate: null })).toBe('Acima de R$ 100 mil')
  })

  it('contador do Classificador soma classe, recompra e indicados', () => {
    expect(groupSummary({ classificador: { classes: ['Ouro'] } }, 'classificador').count).toBe(1)
    expect(groupSummary({ classificador: { classes: ['Ouro', 'Prata'], recompra: ['atrasado'] } }, 'classificador').count).toBe(2)
    expect(groupSummary({ classificador: { classes: ['Ouro'], recompra: ['momento'], indicados: { motivos: ['afinidade'] } } }, 'classificador').count).toBe(3)
    expect(groupSummary({ classificador: { classes: [], recompra: [] } }, 'classificador').count).toBe(0)
  })

  it('aviso: "Sem compra registrada" com período, faturamento ou "Comprou"', () => {
    expect(noPurchaseConflict({ situacaoCompra: ['sem_compra'], faturamento12m: { de: 10_000, ate: null } })).toBe(true)
    expect(noPurchaseConflict({ situacaoCompra: ['sem_compra'], compraProdutos: [{ tipo: 'nao_comprou', produtos: { categorias: ['A'] }, periodoMeses: 6 }] })).toBe(false)
    expect(noPurchaseConflict({ situacaoCompra: ['inativo'], faturamento12m: { de: 10_000, ate: null } })).toBe(false)
  })
})
