import { describe, expect, it } from 'vitest'
import { needsRebalance, orderBetween, rebalance, topOrder } from '@/features/funnel/utils/ordering'
import { moveCardInBoard } from '@/features/funnel/utils/board-cache'
import { resolveDropTarget } from '@/features/funnel/utils/drop-target'
import type { FunnelDto, LeadCardDto } from '@/features/funnel/types'

const card = (id: string, etapa: LeadCardDto['etapa'], ordem: number): LeadCardDto => ({
  id, clientId: `c-${id}`, razaoSocial: id, etapa, ordem, interesse: 1, valorCotacao: null, temCotacaoAberta: false, responsavelId: null, responsavelNome: null,
  conversationId: null, filialId: 'f', campanhaOrigemId: null, campanhaEncerrada: false, motivoPerda: null, ultimaMovimentacaoEm: '2026-09-01T00:00:00Z',
})
const column = (cards: LeadCardDto[]) => ({ cards, total: cards.length, emCotacao: 0 })
const board = (): FunnelDto => ({
  colunas: { prospeccao: column([]), lead: column([card('a', 'lead', 0), card('b', 'lead', 1024), card('c', 'lead', 2048)]), venda_quente: column([card('x', 'venda_quente', 0)]), convertido: column([]) },
  desfechos: { perdido: [], opt_out: [] },
})

describe('ordem dos cards (research R7)', () => {
  it('novo card entra no topo (min − 1024)', () => {
    expect(topOrder(0)).toBe(-1024)
    expect(topOrder(null)).toBe(0)
  })

  it('soltar entre A e B usa a média; nas pontas soma/subtrai 1024', () => {
    expect(orderBetween(0, 1024)).toBe(512)
    expect(orderBetween(2048, null)).toBe(3072)
    expect(orderBetween(null, 0)).toBe(-1024)
  })

  it('rebalanceia quando a diferença fica menor que 1e-6', () => {
    expect(orderBetween(1, 1 + 1e-7)).toBeNull()
    expect(needsRebalance(1, 1 + 1e-7)).toBe(true)
    expect([...rebalance([{ id: 'a' }, { id: 'b' }]).values()]).toEqual([0, 1024])
  })
})

describe('alvo do arraste e cache otimista', () => {
  it('mover para outra coluna sobre um card entra na posição dele', () => {
    expect(resolveDropTarget(board(), 'b', 'x', undefined)).toEqual({ etapa: 'venda_quente', depoisDe: null, antesDe: 'x' })
  })

  it('soltar na coluna vazia vai para o topo; reordenar na mesma coluna usa os vizinhos', () => {
    expect(resolveDropTarget(board(), 'a', '', 'convertido')).toEqual({ etapa: 'convertido', depoisDe: null, antesDe: null })
    expect(resolveDropTarget(board(), 'a', 'c', undefined)).toEqual({ etapa: 'lead', depoisDe: 'c', antesDe: null })
  })

  it('resposta otimista move o card entre colunas e ajusta contagens', () => {
    const next = moveCardInBoard(board(), 'b', { etapa: 'venda_quente', antesDe: 'x' })
    expect(next.colunas.lead.cards.map((c) => c.id)).toEqual(['a', 'c'])
    expect(next.colunas.venda_quente.cards.map((c) => c.id)).toEqual(['b', 'x'])
    expect(next.colunas.venda_quente.total).toBe(2)
    expect(next.colunas.venda_quente.cards[0]!.ordem).toBeLessThan(0)
  })

  it('coluna no teto (total do servidor maior que os cards carregados) ajusta o total por delta (#303)', () => {
    const start = board()
    start.colunas.lead.total = 3450
    const next = moveCardInBoard(start, 'b', { etapa: 'venda_quente', antesDe: 'x' })
    expect(next.colunas.lead.total).toBe(3449)
    expect(next.colunas.venda_quente.total).toBe(2)
    // Reordenar na mesma coluna não muda o total.
    expect(moveCardInBoard(start, 'a', { etapa: 'lead', depoisDe: 'c' }).colunas.lead.total).toBe(3450)
  })
})
