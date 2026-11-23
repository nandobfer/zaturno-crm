import { describe, expect, it } from 'vitest'
import {
  AUTOMATION_LABEL,
  COLUMN_KEY_PATTERN,
  automationOrderIssue,
  DEFAULT_FUNNEL_BOARD,
  DEFAULT_FUNNEL_COLUMNS,
  LOST_STAGE,
  OPT_OUT_STAGE,
  SALE_STAGE,
  cancelsQuotesOnMove,
  colorOf,
  columnInUse,
  columnUsage,
  creatableColumns,
  isOpenStage,
  kanbanColumns,
  labelOf,
  mergeVisibleOrder,
  newColumnKey,
  nextKanbanColumn,
  normalizeLayout,
  outcomeColumns,
  placeColumnAfter,
  reopenTarget,
  reopenStage,
  stageIndex,
  type FunnelBoardDto,
} from '@/features/funnel/board'
import { checkTransition } from '@/features/funnel/utils/transitions'
import { justificationRequired } from '@/features/funnel/utils/move-justification'

/**
 * Funil configurável (ZC-29): funções puras do quadro (modelo do quadro de tarefas do Opex) e as
 * regras do funil lendo a configuração da empresa em vez de uma lista fixa de etapas.
 */

const copy = (): FunnelBoardDto => ({ colunas: DEFAULT_FUNNEL_COLUMNS.map((column) => ({ ...column })), ordem: [...DEFAULT_FUNNEL_BOARD.ordem], automacoes: { ...DEFAULT_FUNNEL_BOARD.automacoes } })

/** Quadro personalizado: uma coluna criada pela pessoa entre Lead e Venda quente. */
function customBoard(): FunnelBoardDto {
  const board = copy()
  board.colunas.push({
    key: 'col-negociacao',
    nome: 'Negociação',
    cor: '#2563EB',
    icone: 'handshake',
    descricao: 'Proposta na mesa.',
    tipo: 'andamento',
    permiteCriacao: false,
    cancelaCotacoes: false,
    exigeJustificativa: true,
  })
  board.ordem = ['prospeccao', 'lead', 'col-negociacao', 'venda_quente', SALE_STAGE]
  return board
}

describe('funções puras do quadro', () => {
  it('normalizeLayout tira chave desconhecida e repetida e completa as que faltam no fim', () => {
    expect(normalizeLayout(['lead', 'sumiu', 'lead', 'prospeccao'], ['prospeccao', 'lead', 'convertido'])).toEqual(['lead', 'prospeccao', 'convertido'])
    expect(normalizeLayout([], ['a', 'b'])).toEqual(['a', 'b'])
  })

  it('placeColumnAfter põe a coluna logo depois da chave; sem ela, no fim', () => {
    expect(placeColumnAfter(['a', 'b', 'c'], 'novo', 'a')).toEqual(['a', 'novo', 'b', 'c'])
    expect(placeColumnAfter(['a', 'b'], 'novo', null)).toEqual(['a', 'b', 'novo'])
    expect(placeColumnAfter(['a', 'b'], 'novo', 'inexistente')).toEqual(['a', 'b', 'novo'])
    expect(placeColumnAfter(['a', 'novo', 'b'], 'novo', 'a')).toEqual(['a', 'novo', 'b'])
  })

  it('mergeVisibleOrder devolve a nova ordem das visíveis nas posições delas (as ocultas ficam)', () => {
    expect(mergeVisibleOrder(['a', 'oculta', 'b', 'c'], ['c', 'a', 'b'])).toEqual(['c', 'oculta', 'a', 'b'])
  })

  it('isOpenStage: só Convertido, Perdido e Opt-out fecham o lead', () => {
    expect([SALE_STAGE, LOST_STAGE, OPT_OUT_STAGE].map(isOpenStage)).toEqual([false, false, false])
    expect(['prospeccao', 'col-negociacao'].map(isOpenStage)).toEqual([true, true])
  })

  it('labelOf/colorOf usam o quadro e caem na chave quando a coluna foi excluída', () => {
    const board = customBoard()
    board.colunas = board.colunas.filter((column) => column.key !== 'col-negociacao')
    board.ordem = board.ordem.filter((key) => key !== 'col-negociacao')
    expect(labelOf(board, 'col-negociacao')).toBe('col-negociacao')
    expect(labelOf(board, 'venda_quente')).toBe('Venda quente')
    expect(colorOf(board, 'prospeccao')).toBe('#A1A1AA')
    expect(labelOf(undefined, 'lead')).toBe('Lead')
  })

  it('a chave nova é col-… e passa no padrão aceito pela API', () => {
    const key = newColumnKey(() => '3f8a1b2c-4d5e-6f70-8192-a3b4c5d6e7f8')
    expect(key).toBe('col-3f8a1b2c4d5e')
    expect(COLUMN_KEY_PATTERN.test(key)).toBe(true)
    expect(COLUMN_KEY_PATTERN.test('venda_quente')).toBe(true)
    expect(COLUMN_KEY_PATTERN.test('Coluna Inválida')).toBe(false)
  })

  it('kanbanColumns segue a ordem do quadro; os desfechos ficam de fora e vêm depois na classificação', () => {
    const board = customBoard()
    expect(kanbanColumns(board).map((column) => column.key)).toEqual(['prospeccao', 'lead', 'col-negociacao', 'venda_quente', SALE_STAGE])
    expect(outcomeColumns(board).map((column) => column.key)).toEqual([LOST_STAGE, OPT_OUT_STAGE])
    expect(stageIndex(board, SALE_STAGE)).toBeLessThan(stageIndex(board, LOST_STAGE))
    expect(stageIndex(board, 'desconhecida')).toBe(Number.MAX_SAFE_INTEGER)
  })

  it('creatableColumns e nextKanbanColumn respeitam as regras da coluna', () => {
    const board = customBoard()
    expect(creatableColumns(board).map((column) => column.key)).toEqual(['prospeccao', 'lead', 'venda_quente'])
    expect(nextKanbanColumn(board, 'lead')?.key).toBe('col-negociacao')
    expect(nextKanbanColumn(board, SALE_STAGE)).toBeNull()
  })

  it('columnInUse: papel de desfecho e automação prendem a coluna (o resto é livre)', () => {
    const board = customBoard()
    expect(columnUsage(board, 'prospeccao').automacoes).toEqual(['entrada'])
    expect(columnInUse(board, 'prospeccao')).toBe(true)
    expect(columnUsage(board, SALE_STAGE).papel).toBe('venda')
    expect(columnInUse(board, 'col-negociacao')).toBe(false)
    board.automacoes = { entrada: 'prospeccao', resposta: 'col-negociacao', primeiraCotacao: null }
    expect(columnInUse(board, 'col-negociacao')).toBe(true)
    expect(columnUsage(board, 'col-negociacao').automacoes).toEqual(['resposta'])
  })

  it('reabertura: Perdido vai para a coluna da resposta e a Venda volta para a última de andamento', () => {
    const board = customBoard()
    expect(reopenStage(board)).toBe('lead')
    expect(reopenTarget(board, LOST_STAGE)).toBe('lead')
    expect(reopenTarget(board, SALE_STAGE)).toBe('venda_quente')
    board.automacoes = { entrada: 'prospeccao', resposta: null, primeiraCotacao: null }
    expect(reopenTarget(board, LOST_STAGE)).toBe('prospeccao')
  })

  it('cancelsQuotesOnMove só vale para coluna com a regra e movimento de volta', () => {
    const board = customBoard()
    expect(cancelsQuotesOnMove(board, 'venda_quente', 'lead')).toBe(true)
    expect(cancelsQuotesOnMove(board, 'lead', 'venda_quente')).toBe(false)
    expect(cancelsQuotesOnMove(board, 'col-negociacao', 'lead')).toBe(true)
    expect(cancelsQuotesOnMove(board, 'lead', 'col-negociacao')).toBe(false)
  })

  it('automationOrderIssue: resposta depois da entrada e primeira cotação depois das duas', () => {
    const board = customBoard()
    expect(automationOrderIssue(board)).toBeNull()
    expect(automationOrderIssue({ ...board, automacoes: { entrada: 'lead', resposta: 'prospeccao', primeiraCotacao: null } })).toContain('resposta do cliente')
    expect(automationOrderIssue({ ...board, automacoes: { entrada: 'prospeccao', resposta: 'col-negociacao', primeiraCotacao: 'lead' } })).toContain('primeira cotação')
    expect(automationOrderIssue({ ...board, ordem: ['venda_quente', 'prospeccao', 'lead', 'col-negociacao', SALE_STAGE] })).toContain('primeira cotação')
    expect(automationOrderIssue({ ...board, automacoes: { entrada: 'prospeccao', resposta: null, primeiraCotacao: null } })).toBeNull()
  })

  it('AUTOMATION_LABEL nomeia as três automações', () => {
    expect(Object.keys(AUTOMATION_LABEL)).toEqual(['entrada', 'resposta', 'primeiraCotacao'])
  })
})

describe('regras do funil com a configuração da empresa', () => {
  it('a coluna criada pela pessoa participa do movimento manual como qualquer outra', () => {
    const board = customBoard()
    expect(checkTransition({ from: 'lead', to: 'col-negociacao', path: 'arrastar' }, board)).toEqual({ ok: true, eventType: 'etapa', requires: 'funnel.move' })
    expect(checkTransition({ from: 'col-negociacao', to: 'venda_quente', path: 'card' }, board)).toMatchObject({ ok: true, requires: 'funnel.move' })
  })

  it('automação só avança na ordem do quadro e nunca converte', () => {
    const board = customBoard()
    expect(checkTransition({ from: 'prospeccao', to: 'lead', path: 'automatico' }, board)).toMatchObject({ ok: true, requires: null })
    expect(checkTransition({ from: 'lead', to: 'venda_quente', path: 'automatico' }, board)).toMatchObject({ ok: true, requires: null })
    // A automação nunca volta: o destino antes da origem não é movimento automático.
    expect(checkTransition({ from: 'lead', to: 'prospeccao', path: 'automatico' }, board)).toMatchObject({ ok: false })
    expect(checkTransition({ from: 'venda_quente', to: SALE_STAGE, path: 'automatico' }, board)).toMatchObject({ ok: false, code: 'CONVERTED_MANUAL' })
  })

  it('automação desligada não move', () => {
    const board = customBoard()
    board.automacoes = { entrada: 'prospeccao', resposta: null, primeiraCotacao: null }
    expect(checkTransition({ from: 'prospeccao', to: 'lead', path: 'automatico' }, board)).toMatchObject({ ok: false })
    expect(checkTransition({ from: 'prospeccao', to: 'venda_quente', path: 'automatico' }, board)).toMatchObject({ ok: false })
  })

  it('automação apontada para uma coluna criada pela pessoa funciona', () => {
    const board = customBoard()
    board.automacoes = { entrada: 'prospeccao', resposta: 'col-negociacao', primeiraCotacao: 'venda_quente' }
    expect(checkTransition({ from: 'prospeccao', to: 'col-negociacao', path: 'automatico' }, board)).toMatchObject({ ok: true })
    expect(checkTransition({ from: 'prospeccao', to: 'col-negociacao', path: 'vinculo' }, board)).toMatchObject({ ok: true })
    // A 1ª cotação sai da entrada ou da resposta, não de qualquer coluna.
    expect(checkTransition({ from: 'lead', to: 'venda_quente', path: 'automatico' }, board)).toMatchObject({ ok: false })
  })

  it('justificativa: voltar no kanban, reabrir e a regra da coluna', () => {
    const board = customBoard()
    expect(justificationRequired({ from: 'venda_quente', to: 'lead', respondeu: true, temCotacaoAberta: false }, board)).toBe(true)
    expect(justificationRequired({ from: 'lead', to: 'col-negociacao', respondeu: true, temCotacaoAberta: false }, board)).toBe(true)
    expect(justificationRequired({ from: SALE_STAGE, to: 'venda_quente', respondeu: true, temCotacaoAberta: false }, board)).toBe(true)
  })

  it('justificativa: entrar na resposta sem o cliente ter respondido, e na 1ª cotação sem cotação', () => {
    const board = customBoard()
    expect(justificationRequired({ from: 'prospeccao', to: 'lead', respondeu: false, temCotacaoAberta: false }, board)).toBe(true)
    expect(justificationRequired({ from: 'prospeccao', to: 'lead', respondeu: true, temCotacaoAberta: false }, board)).toBe(false)
    expect(justificationRequired({ from: 'lead', to: 'venda_quente', respondeu: true, temCotacaoAberta: false }, board)).toBe(true)
    expect(justificationRequired({ from: 'lead', to: 'venda_quente', respondeu: true, temCotacaoAberta: true }, board)).toBe(false)
  })

  it('justificativa: coluna própria sem a regra não pede justificativa ao avançar', () => {
    const board = customBoard()
    board.colunas = board.colunas.map((column) => (column.key === 'col-negociacao' ? { ...column, exigeJustificativa: false } : column))
    expect(justificationRequired({ from: 'lead', to: 'col-negociacao', respondeu: true, temCotacaoAberta: false }, board)).toBe(false)
  })

  it('Perdido é reaberto na coluna da resposta configurada', () => {
    const board = customBoard()
    expect(checkTransition({ from: LOST_STAGE, to: 'lead', path: 'card' }, board)).toMatchObject({ ok: true, eventType: 'reabertura' })
    expect(checkTransition({ from: LOST_STAGE, to: 'col-negociacao', path: 'card' }, board)).toMatchObject({ ok: false })
  })

  it('o quadro de fábrica mantém o comportamento de antes da ZC-29', () => {
    expect(checkTransition({ from: 'prospeccao', to: 'lead', path: 'automatico' })).toMatchObject({ ok: true, requires: null })
    expect(checkTransition({ from: 'lead', to: 'venda_quente', path: 'automatico' })).toMatchObject({ ok: true, requires: null })
    expect(justificationRequired({ from: 'venda_quente', to: 'lead', respondeu: true, temCotacaoAberta: false })).toBe(true)
  })
})
