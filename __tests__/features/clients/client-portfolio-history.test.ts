import { describe, expect, it } from 'vitest'
import {
  buildPortfolioPeriods,
  portfolioEventForMotivo,
  portfolioEventLabel,
  portfolioHistoryEntry,
  type PortfolioChange,
} from '@/features/clients/utils/client-portfolio-history'

const JOAO = 'aaaaaaaaaaaaaaaaaaaaaa01'
const MARIA = 'aaaaaaaaaaaaaaaaaaaaaa02'
const GERENTE = 'aaaaaaaaaaaaaaaaaaaaaa03'
const names = new Map([[JOAO, 'João'], [MARIA, 'Maria'], [GERENTE, 'Carla']])
const at = (day: number) => new Date(`2026-10-${String(day).padStart(2, '0')}T12:00:00Z`)
const change = (over: Partial<PortfolioChange>): PortfolioChange => ({ de: null, para: null, em: at(1), evento: 'bolsao', porId: null, ...over })

describe('Histórico da carteira (issue #86)', () => {
  it('entrada só quando o dono muda', () => {
    expect(portfolioHistoryEntry({ before: JOAO, after: JOAO, evento: 'edicao', porId: GERENTE, now: at(1) })).toBeUndefined()
    expect(portfolioHistoryEntry({ before: null, after: null, evento: 'importacao', porId: GERENTE, now: at(1) })).toBeUndefined()
    expect(portfolioHistoryEntry({ before: null, after: MARIA, evento: 'venda', porId: MARIA, now: at(1) })).toEqual({ de: null, para: MARIA, em: at(1), evento: 'venda', porId: MARIA })
  })

  it('textos de cada evento', () => {
    expect(portfolioEventLabel('bolsao', 'João')).toBe('Assumiu do Bolsão')
    expect(portfolioEventLabel('atribuicao', 'Carla')).toBe('Atribuído por Carla')
    expect(portfolioEventLabel('vinculo', 'João')).toBe('Vinculou o contato')
    expect(portfolioEventLabel('venda', 'Maria')).toBe('Fechou a venda')
    expect(portfolioEventLabel('importacao', 'Carla')).toBe('Importação de planilha por Carla')
    expect(portfolioEventLabel('devolucao', 'João')).toBe('Devolvido por João')
    expect(portfolioEventLabel('edicao', 'Carla')).toBe('Alterado por Carla')
    expect(portfolioEventLabel('devolucao', null)).toBe('Devolvido')
  })

  it('motivo do setClientSeller vira o evento', () => {
    expect(portfolioEventForMotivo('bolsao')).toBe('bolsao')
    expect(portfolioEventForMotivo('atribuicao')).toBe('atribuicao')
    expect(portfolioEventForMotivo('vinculo')).toBe('vinculo')
    expect(portfolioEventForMotivo('venda')).toBe('venda')
    expect(portfolioEventForMotivo('devolucao')).toBe('devolucao')
  })

  it('um período por dono, do mais recente ao mais antigo, com desde/até e os eventos de entrada e saída', () => {
    const periods = buildPortfolioPeriods(
      [
        change({ de: JOAO, para: null, em: at(10), evento: 'devolucao', porId: JOAO }),
        change({ de: null, para: JOAO, em: at(2), evento: 'bolsao', porId: JOAO }),
        change({ de: null, para: MARIA, em: at(20), evento: 'venda', porId: GERENTE }),
      ],
      names,
    )
    expect(periods.map((period) => [period.donoId, period.desde, period.ate, period.entrada, period.saida])).toEqual([
      [MARIA, at(20), null, 'Fechou a venda', null],
      [null, at(10), at(20), 'Devolvido por João', 'Fechou a venda'],
      [JOAO, at(2), at(10), 'Assumiu do Bolsão', 'Devolvido por João'],
    ])
  })

  it('dono de antes do histórico: João devolvido mostra a data de até e "Devolvido por João" (critério 4)', () => {
    const [bolsao, joao] = buildPortfolioPeriods([change({ de: JOAO, para: null, em: at(15), evento: 'devolucao', porId: JOAO })], names)
    expect(joao).toMatchObject({ donoId: JOAO, desde: null, ate: at(15), entrada: null, saida: 'Devolvido por João' })
    expect(bolsao).toMatchObject({ donoId: null, desde: at(15), ate: null })
  })

  it('sem trocas, sem períodos', () => {
    expect(buildPortfolioPeriods([], names)).toEqual([])
  })

  it('eventos da movimentação da carteira (issue #88): transferência, pedido aprovado e devolução por falta de contato', () => {
    const periods = buildPortfolioPeriods(
      [
        change({ de: JOAO, para: MARIA, em: at(2), evento: 'transferencia', porId: GERENTE }),
        change({ de: MARIA, para: null, em: at(5), evento: 'sem_contato', porId: null, dias: 90 }),
        change({ de: null, para: JOAO, em: at(8), evento: 'pedido', porId: GERENTE }),
      ],
      names,
    )
    expect(periods.map((period) => period.entrada)).toEqual(['Pedido aprovado por ' + names.get(GERENTE), 'Voltou ao Bolsão por 90 dias sem contato', 'Transferido por ' + names.get(GERENTE), null])
    expect(portfolioEventForMotivo('sem_contato')).toBe('sem_contato')
  })

})
