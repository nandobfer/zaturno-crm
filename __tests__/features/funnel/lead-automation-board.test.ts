import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Types } from 'mongoose'

/**
 * Automações do funil lendo o quadro da empresa (ZC-29): resposta do cliente, primeira cotação e
 * entrada por mensagem seguem as colunas configuradas; automação desligada (`null`) não move.
 */

const mocks = vi.hoisted(() => ({
  board: null as unknown,
  activeLead: null as Record<string, unknown> | null,
  openContactLead: null as Record<string, unknown> | null,
  client: null as Record<string, unknown> | null,
  leadUpdateOne: vi.fn(),
  findOneAndUpdate: vi.fn(),
  createLead: vi.fn(async () => ({ lead: { _id: 'novo' }, created: true })),
  recordLeadEvent: vi.fn(),
  publishLeadMoved: vi.fn(),
}))

const chain = (value: unknown) => {
  const query = { sort: () => query, select: () => query, lean: async () => value }
  return query
}

vi.mock('@/lib/audit/record', () => ({ recordAudit: vi.fn() }))
vi.mock('@/features/campaigns/services/dispatch-opt-out', () => ({ removeClientFromActiveCampaigns: vi.fn() }))
vi.mock('@/features/funnel/services/lead-access', () => ({ recordLeadEvent: mocks.recordLeadEvent, publishLeadMoved: mocks.publishLeadMoved }))
vi.mock('@/features/funnel/services/lead-creation-service', () => ({ createLead: mocks.createLead, findOpenLead: async () => mocks.openContactLead }))
vi.mock('@/features/funnel/services/funnel-board-service', () => ({ getFunnelBoard: async () => mocks.board }))
vi.mock('@/lib/db/models/Client', () => ({ Client: { findOne: () => chain(mocks.client) } }))
vi.mock('@/lib/db/models/Lead', () => ({
  Lead: {
    // Com `emAndamento` é a busca do lead aberto; sem ele, o topo da coluna de destino.
    findOne: (filter: Record<string, unknown>) => chain(filter.emAndamento ? mocks.activeLead : { ordem: 0 }),
    updateOne: mocks.leadUpdateOne,
    findOneAndUpdate: (filter: Record<string, unknown>, update: { $set: Record<string, unknown> }) => {
      mocks.findOneAndUpdate(filter, update)
      return chain({ ...mocks.activeLead, ...update.$set })
    },
  },
}))

import { onClientReply, onFirstQuote, onInboundMessage } from '@/features/funnel/services/lead-automation'
import { DEFAULT_FUNNEL_AUTOMATIONS, DEFAULT_FUNNEL_COLUMNS, type FunnelAutomations, type FunnelBoardDto } from '@/features/funnel/board'

const COMPANY = 'aaaaaaaaaaaaaaaaaaaaaaaa'
const CLIENT = new Types.ObjectId()

/** Quadro com duas colunas criadas pela pessoa: Triagem (entrada) e Negociação (resposta/cotação). */
function board(automacoes: Partial<FunnelAutomations> = {}): FunnelBoardDto {
  const custom = (key: string, nome: string) => ({ key, nome, cor: '#2563EB', icone: 'star' as const, descricao: '', tipo: 'andamento' as const, permiteCriacao: true, cancelaCotacoes: false, exigeJustificativa: false })
  return {
    colunas: [...DEFAULT_FUNNEL_COLUMNS.map((column) => ({ ...column })), custom('col-triagem', 'Triagem'), custom('col-negociacao', 'Negociação')],
    ordem: ['col-triagem', 'prospeccao', 'lead', 'col-negociacao', 'venda_quente', 'convertido'],
    automacoes: { entrada: 'col-triagem', resposta: 'col-negociacao', primeiraCotacao: 'venda_quente', ...automacoes },
  }
}

const lead = (etapa: string) => ({ _id: new Types.ObjectId(), companyId: COMPANY, clientId: CLIENT, etapa, respondeuEm: null })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.board = board()
  mocks.activeLead = null
  mocks.openContactLead = null
  mocks.client = null
})

describe('resposta do cliente (onClientReply)', () => {
  it('leva da coluna de ENTRADA configurada para a coluna de RESPOSTA configurada', async () => {
    mocks.activeLead = lead('col-triagem')
    await onClientReply(COMPANY, CLIENT)
    expect(mocks.findOneAndUpdate).toHaveBeenCalledWith(expect.objectContaining({ etapa: 'col-triagem' }), expect.objectContaining({ $set: expect.objectContaining({ etapa: 'col-negociacao' }) }))
    expect(mocks.recordLeadEvent).toHaveBeenCalledWith(expect.objectContaining({ de: 'col-triagem', para: 'col-negociacao', caminho: 'automatico' }), undefined)
  })

  it('lead fora da coluna de entrada só grava a resposta (não move)', async () => {
    mocks.activeLead = lead('prospeccao')
    await onClientReply(COMPANY, CLIENT)
    expect(mocks.leadUpdateOne).toHaveBeenCalledWith(expect.anything(), { $set: { respondeuEm: expect.any(Date) } })
    expect(mocks.findOneAndUpdate).not.toHaveBeenCalled()
  })

  it('automação de resposta desligada (null): grava a resposta e não move', async () => {
    mocks.board = board({ resposta: null })
    mocks.activeLead = lead('col-triagem')
    await onClientReply(COMPANY, CLIENT)
    expect(mocks.leadUpdateOne).toHaveBeenCalled()
    expect(mocks.findOneAndUpdate).not.toHaveBeenCalled()
  })
})

describe('primeira cotação (onFirstQuote)', () => {
  it('das colunas de entrada ou resposta configuradas para a coluna da primeira cotação', async () => {
    for (const etapa of ['col-triagem', 'col-negociacao']) {
      mocks.findOneAndUpdate.mockClear()
      mocks.activeLead = lead(etapa)
      await onFirstQuote(COMPANY, mocks.activeLead as never, 'u1')
      expect(mocks.findOneAndUpdate).toHaveBeenCalledWith(expect.objectContaining({ etapa }), expect.objectContaining({ $set: expect.objectContaining({ etapa: 'venda_quente' }) }))
    }
  })

  it('de uma coluna que não é entrada nem resposta, não move (ex.: Lead quando a resposta é outra)', async () => {
    mocks.activeLead = lead('lead')
    await onFirstQuote(COMPANY, mocks.activeLead as never, 'u1')
    expect(mocks.findOneAndUpdate).not.toHaveBeenCalled()
  })

  it('automação da primeira cotação desligada (null): não move', async () => {
    mocks.board = board({ primeiraCotacao: null })
    mocks.activeLead = lead('col-negociacao')
    await onFirstQuote(COMPANY, mocks.activeLead as never, 'u1')
    expect(mocks.findOneAndUpdate).not.toHaveBeenCalled()
  })
})

describe('entrada por mensagem (onInboundMessage)', () => {
  it('número desconhecido nasce na coluna de ENTRADA configurada', async () => {
    await onInboundMessage(COMPANY, { _id: new Types.ObjectId(), clientId: null, filialId: null, optOutEm: null })
    expect(mocks.createLead).toHaveBeenCalledWith(expect.objectContaining({ etapa: 'col-triagem', origem: 'inbound' }))
  })

  it('cliente cadastrado sem lead nasce na coluna de RESPOSTA; sem ela, na de entrada', async () => {
    mocks.client = { _id: CLIENT, filialId: null, vendedorId: null, optOut: null }
    await onInboundMessage(COMPANY, { _id: new Types.ObjectId(), clientId: CLIENT })
    expect(mocks.createLead).toHaveBeenLastCalledWith(expect.objectContaining({ etapa: 'col-negociacao' }))
    mocks.board = board({ resposta: null })
    await onInboundMessage(COMPANY, { _id: new Types.ObjectId(), clientId: CLIENT })
    expect(mocks.createLead).toHaveBeenLastCalledWith(expect.objectContaining({ etapa: 'col-triagem' }))
  })

  it('o quadro de fábrica mantém o comportamento de antes (Prospecção → Lead)', async () => {
    mocks.board = { colunas: DEFAULT_FUNNEL_COLUMNS.map((column) => ({ ...column })), ordem: ['prospeccao', 'lead', 'venda_quente', 'convertido'], automacoes: { ...DEFAULT_FUNNEL_AUTOMATIONS } }
    mocks.activeLead = lead('prospeccao')
    await onClientReply(COMPANY, CLIENT)
    expect(mocks.recordLeadEvent).toHaveBeenCalledWith(expect.objectContaining({ de: 'prospeccao', para: 'lead' }), undefined)
  })
})
