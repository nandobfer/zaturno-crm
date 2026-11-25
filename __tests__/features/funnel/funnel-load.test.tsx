/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render } from '@testing-library/react'
import { framerMotionMock } from '../../helpers/framer-motion'

const mocks = vi.hoisted(() => ({ leadFind: vi.fn(), sort: vi.fn(), leads: [] as Array<Record<string, unknown>>, quotes: [] as Array<Record<string, unknown>> }))
const { empty } = vi.hoisted(() => ({
  empty: () => {
    const query: { select: () => unknown; lean: () => Promise<unknown[]> } = { select: () => query, lean: () => Promise.resolve([]) }
    return query
  },
}))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/features/users/services/company-members', () => ({ memberNames: vi.fn(async () => new Map()) }))
vi.mock('@/lib/db/models/Lead', () => ({
  Lead: {
    // Simula o Mongo no essencial: filtra pela etapa da consulta e aplica o limite.
    find: (filter: { etapa?: string }) => {
      mocks.leadFind(filter)
      let max = Infinity
      const query = {
        sort: (spec: unknown) => (mocks.sort(spec), query),
        limit: (n: number) => ((max = n), query),
        select: () => query,
        lean: () => Promise.resolve(mocks.leads.filter((lead) => !filter.etapa || lead.etapa === filter.etapa).slice(0, max)),
      }
      return query
    },
    countDocuments: async (filter: { etapa?: string }) => mocks.leads.filter((lead) => !filter.etapa || lead.etapa === filter.etapa).length,
  },
}))
vi.mock('@/lib/db/models/Client', () => ({ Client: { find: empty } }))
vi.mock('@/lib/db/models/Conversation', () => ({ Conversation: { find: empty } }))
vi.mock('@/lib/db/models/Quote', () => ({ Quote: { find: () => ({ select: () => ({ lean: () => Promise.resolve(mocks.quotes) }) }) } }))
vi.mock('@/lib/db/models/Campaign', () => ({ Campaign: { find: empty } }))
// Card do funil (ZC-46): contato principal e campos do card sem banco.
vi.mock('@/lib/db/models/Contact', () => ({ Contact: { find: empty } }))
vi.mock('@/features/custom-fields/services/custom-field-service', () => ({ getVisibleCustomFields: vi.fn(async () => []) }))
// Quadro do funil (ZC-29): o de fábrica, sem banco.
vi.mock('@/features/funnel/services/funnel-board-service', async () => {
  const { DEFAULT_FUNNEL_BOARD, columnOf, creatableColumns } = await import('@/features/funnel/board')
  return {
    getFunnelBoard: async () => DEFAULT_FUNNEL_BOARD,
    assertStage: (board: typeof DEFAULT_FUNNEL_BOARD, key: string) => columnOf(board, key),
    assertCreatableStage: (board: typeof DEFAULT_FUNNEL_BOARD, key: string) => (creatableColumns(board).some((item) => item.key === key) ? columnOf(board, key) : undefined),
  }
})

/** Quadro da empresa usado no kanban: o de fábrica. */
const config = (): FunnelBoardDto => ({ colunas: DEFAULT_FUNNEL_COLUMNS.map((column) => ({ ...column })), ordem: [...DEFAULT_FUNNEL_ORDER], automacoes: { ...DEFAULT_FUNNEL_AUTOMATIONS } })

// jsdom não mede layout: dá altura ao contêiner rolável para o virtualizador calcular a janela.
beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(640)
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(300)
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ width: 300, height: 640, top: 0, left: 0, right: 300, bottom: 640, x: 0, y: 0, toJSON: () => ({}) })
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  mocks.quotes = []
})

import { listFunnel, MAX_LEADS_PER_STAGE } from '@/features/funnel/services/lead-query'
import { FunnelBoard } from '@/features/funnel/components/FunnelBoard'
import { DEFAULT_FUNNEL_AUTOMATIONS, DEFAULT_FUNNEL_COLUMNS, DEFAULT_FUNNEL_ORDER, kanbanColumns, type FunnelBoardDto } from '@/features/funnel/board'
import { LeadCardView } from '@/features/funnel/components/LeadCard'
import type { FunnelDto, LeadCardDto } from '@/features/funnel/types'
import { companyCtx, IDS } from '../../helpers/auth'

const hex = (n: number) => n.toString(16).padStart(24, '0')

describe('carga do funil', () => {
  it('lista 500 leads filtrando por companyId (prefixo do índice { companyId, etapa, ordem }) e ordenando por ordem, dentro do orçamento', async () => {
    const stages = ['prospeccao', 'lead', 'venda_quente', 'convertido']
    mocks.leads = Array.from({ length: 500 }, (_, i) => ({
      _id: hex(i + 1), companyId: IDS.companyA, clientId: hex(10_000 + i), filialId: IDS.branch1, etapa: stages[i % 4], ordem: i * 1024,
      interesse: i % 6, respondeuEm: new Date('2026-09-20'), responsavelId: null, campanhaOrigemId: null, motivoPerda: null, ultimaMovimentacaoEm: new Date('2026-09-20'),
    }))
    const started = performance.now()
    const board = await listFunnel(companyCtx(['diretoria']), {})
    const elapsed = performance.now() - started

    expect(JSON.stringify(mocks.leadFind.mock.calls[0]![0])).toContain(IDS.companyA)
    expect(mocks.sort).toHaveBeenCalledWith({ ordem: 1, _id: 1 })
    expect(board.colunas.lead.total).toBe(125)
    expect(elapsed).toBeLessThan(500)
  })

  it('FunnelBoard com 500 cards renderiza só os visíveis (virtualização acima de 50 por coluna)', () => {
    const card = (i: number): LeadCardDto => ({
      id: `l${i}`, clientId: `c${i}`, razaoSocial: `Cliente ${i}`, etapa: 'lead', ordem: i, interesse: 1, valorCotacao: null, temCotacaoAberta: false, responsavelId: null, responsavelNome: null,
      conversationId: null, filialId: 'f', campanhaOrigemId: null, campanhaEncerrada: false, motivoPerda: null, ultimaMovimentacaoEm: '2026-09-01T00:00:00Z',
    })
    const cards = Array.from({ length: 500 }, (_, i) => card(i))
    const col = (list: LeadCardDto[]) => ({ cards: list, total: list.length, emCotacao: 0 })
    const board: FunnelDto = { colunas: { prospeccao: col([]), lead: col(cards), venda_quente: col([]), convertido: col([]) }, desfechos: { perdido: [], opt_out: [] } }
    const { container } = render(
      <FunnelBoard
        config={config()}
        stages={kanbanColumns(config())}
        board={board}
        canDrag={false}
        canConfigure={false}
        onReorder={vi.fn()}
        onEditColumn={vi.fn()}
        onDeleteColumn={vi.fn()}
        onCreateAfter={vi.fn()}
        onMove={vi.fn()}
        actionsFor={() => ({ members: [], canAssign: false, canSelect: false, canMarkLost: false, selected: false, onToggleSelect: vi.fn(), onAssign: vi.fn(), onOpen: vi.fn(), onOpenChat: vi.fn(), onMarkLost: vi.fn() })}
      />,
    )
    const rendered = container.querySelectorAll('[data-testid^="lead-card-"]').length
    expect(rendered).toBeGreaterThan(0)
    expect(rendered).toBeLessThan(60)
  })
})

describe('teto de cards por etapa (#303)', () => {
  const leadDoc = (n: number, etapa: string, ordem: number) => ({
    _id: hex(n), companyId: IDS.companyA, clientId: hex(50_000 + n), filialId: IDS.branch1, etapa, ordem, interesse: 1, respondeuEm: null, responsavelId: null,
    campanhaOrigemId: null, motivoPerda: null, ultimaMovimentacaoEm: new Date('2026-11-13'),
  })

  it('Prospecção acima do teto não esvazia Lead e Venda quente, e o total da coluna é a contagem real', async () => {
    // Campanha despeja leads no topo da Prospecção: ordens bem mais negativas que as das outras colunas.
    mocks.leads = [
      ...Array.from({ length: MAX_LEADS_PER_STAGE + 450 }, (_, i) => leadDoc(i + 1, 'prospeccao', -(i + 2) * 1024)),
      ...Array.from({ length: 9 }, (_, i) => leadDoc(90_000 + i, 'lead', -i * 1024)),
      leadDoc(95_000, 'venda_quente', 0),
    ]
    const board = await listFunnel(companyCtx(['diretoria']), {})

    expect(board.colunas.lead.cards).toHaveLength(9)
    expect(board.colunas.venda_quente.cards).toHaveLength(1)
    expect(board.colunas.prospeccao.cards).toHaveLength(MAX_LEADS_PER_STAGE)
    expect(board.colunas.prospeccao.total).toBe(MAX_LEADS_PER_STAGE + 450)
    // Cada etapa é consultada à parte, sem perder o escopo da empresa.
    const etapas = mocks.leadFind.mock.calls.map(([filter]) => (filter as { etapa: string }).etapa)
    expect(etapas).toEqual(expect.arrayContaining(['prospeccao', 'lead', 'venda_quente', 'convertido', 'perdido', 'opt_out']))
    expect(JSON.stringify(mocks.leadFind.mock.calls.at(-1)![0])).toContain(IDS.companyA)
  })
})

describe('valor da cotação no card (#122)', () => {
  const leadDoc = (n: number, etapa: string) => ({
    _id: hex(n), companyId: IDS.companyA, clientId: null, contactId: null, filialId: IDS.branch1, etapa, ordem: n, interesse: 3, respondeuEm: null, responsavelId: null,
    campanhaOrigemId: null, motivoPerda: null, ultimaMovimentacaoEm: new Date('2026-10-23'),
  })

  it('Convertido mostra só a conversão atual (aceita mais recente); Venda quente, só as cotações abertas', async () => {
    mocks.leads = [leadDoc(1, 'convertido'), leadDoc(2, 'venda_quente')]
    mocks.quotes = [
      // Lead convertido, reaberto e convertido de novo: duas aceitas, vale a mais recente.
      { leadId: hex(1), status: 'aceita', total: 6395.6, aceitaEm: new Date('2026-10-23T18:15:00Z') },
      { leadId: hex(1), status: 'aceita', total: 3870, aceitaEm: new Date('2026-10-23T18:48:00Z') },
      // Reaberto para Venda quente: a aceita antiga não entra; as abertas somam.
      { leadId: hex(2), status: 'aceita', total: 5000, aceitaEm: new Date('2026-10-20T10:00:00Z') },
      { leadId: hex(2), status: 'aberta', total: 100 },
      { leadId: hex(2), status: 'aberta', total: 50 },
    ]
    const board = await listFunnel(companyCtx(['diretoria']), {})
    expect(board.colunas.convertido.cards[0]!.valorCotacao).toBe(3870)
    expect(board.colunas.convertido.emCotacao).toBe(3870)
    expect(board.colunas.venda_quente.cards[0]!.valorCotacao).toBe(150)
  })

})
