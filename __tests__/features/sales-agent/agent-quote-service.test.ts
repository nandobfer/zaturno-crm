import { beforeEach, describe, expect, it, vi } from 'vitest'
// Quadro do funil (ZC-29): o de fábrica; estes testes não exercitam a configuração.
vi.mock('@/features/funnel/services/funnel-board-service', async () => (await import('../../helpers/funnel-board')).funnelBoardServiceMock())

const mocks = vi.hoisted(() => ({
  ctx: vi.fn(),
  openLead: vi.fn(),
  quoteFind: vi.fn(),
  createQuote: vi.fn(),
  sendQuoteFromAgent: vi.fn(),
  decideOwner: vi.fn(),
  sessionUpdate: vi.fn(),
  event: vi.fn(),
  publish: vi.fn(),
  sendDocument: vi.fn(),
}))

const chain = (value: unknown) => {
  const query = { select: () => query, sort: () => query, limit: () => query, lean: () => Promise.resolve(value) }
  return query
}

vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/db/models/AgentSession', () => ({ AgentSession: { updateOne: mocks.sessionUpdate } }))
vi.mock('@/lib/db/models/Contact', () => ({ Contact: { findOne: () => chain({ nome: 'Fernando Burgos' }) } }))
vi.mock('@/lib/db/models/Quote', () => ({ Quote: { find: (...a: unknown[]) => chain(mocks.quoteFind(...a)) } }))
vi.mock('@/lib/db/models/User', () => ({ User: { findById: () => chain({ nome: 'Carlos Lima', telefone: '(44) 99999-0000', email: 'carlos@exemplo.com' }) } }))
vi.mock('@/lib/pusher/channels', () => ({ publishToChannels: mocks.publish, userChannel: (id: string) => `private-user-${id}` }))
vi.mock('@/features/conversations/services/conversation-assignment', () => ({ decideConversationOwner: mocks.decideOwner }))
vi.mock('@/features/conversations/services/conversation-events', () => ({ recordConversationEvent: mocks.event }))
vi.mock('@/features/funnel/services/quote-service', () => ({ createQuote: mocks.createQuote }))
vi.mock('@/features/funnel/services/quote-send-service', () => ({ sendQuoteFromAgent: mocks.sendQuoteFromAgent }))
vi.mock('@/features/sales-agent/services/agent-messages', () => ({ sendAgentDocument: mocks.sendDocument }))
vi.mock('@/features/sales-agent/services/context-service', () => ({ openLeadFor: mocks.openLead }))
vi.mock('@/features/sales-agent/services/system-context', () => ({ agentCompanyContext: mocks.ctx }))

import { sendAgentQuote } from '@/features/sales-agent/services/agent-quote-service'

const SESSION = { _id: '0000000000000000000000e1' } as never
const QUOTE = '0000000000000000000000f1'
const conversation = (over: Record<string, unknown> = {}) => ({ _id: 'cv1', companyId: 'co1', contactId: 'ct1', clientId: 'cl1', ...over }) as never
const request = { itens: [{ productId: 'p1', nome: 'Meteor 350', quantidade: 1, precoUnitario: 24990, precoTabela: 24990, subtotal: 24990, oferta: null }], total: 24990, economia: 0 }
const input = (over: Record<string, unknown> = {}) => ({ session: SESSION, conversation: conversation(), request, agentName: 'Rian', prazoDias: 7, ...over })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.ctx.mockResolvedValue({ companyId: 'co1' })
  mocks.openLead.mockResolvedValue({ _id: 'l1', etapa: 'lead' })
  mocks.quoteFind.mockReturnValue([])
  mocks.createQuote.mockResolvedValue({ id: QUOTE, codigo: 'COT-000002' })
  mocks.sendQuoteFromAgent.mockResolvedValue({})
  mocks.decideOwner.mockResolvedValue({ tipo: 'atribuir', userId: 'u1' })
})

describe('cotação enviada pelo Agente Vendedor depois do turno', () => {
  it('cria a cotação do agente, envia com o vendedor da carteira no PDF, registra a pílula e avisa o vendedor', async () => {
    const result = await sendAgentQuote(input())
    expect(result).toEqual({ ok: true, quoteId: QUOTE, codigo: 'COT-000002' })
    expect(mocks.createQuote).toHaveBeenCalledWith({ companyId: 'co1' }, 'l1', { itens: [{ productId: 'p1', quantidade: 1 }] }, { origem: 'agente' })
    expect(mocks.sendQuoteFromAgent).toHaveBeenCalledWith({ companyId: 'co1' }, 'l1', QUOTE, expect.objectContaining({ prazoDias: 7, autorNome: 'Agente Atendente (Rian)', vendedor: { nome: 'Carlos Lima', telefone: '(44) 99999-0000', email: 'carlos@exemplo.com' } }))
    // O documento sai pela conversa com a autoria do agente.
    await mocks.sendQuoteFromAgent.mock.calls[0]![3].deliver({ storageKey: 'k', fileName: 'Cotacao-COT-000002.pdf', size: 10 })
    expect(mocks.sendDocument).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ legenda: 'Cotação COT-000002', agenteNome: 'Rian' }))
    expect(mocks.event).toHaveBeenCalledWith(expect.objectContaining({ tipo: 'agente_cotacao', dados: expect.objectContaining({ codigo: 'COT-000002', quoteId: QUOTE }) }))
    expect(mocks.sessionUpdate).toHaveBeenCalled()
    expect(mocks.publish).toHaveBeenCalledWith(['private-user-u1'], 'agent-quote-sent', expect.objectContaining({ codigo: 'COT-000002', contatoNome: 'Fernando Burgos' }), 'co1')
  })

  it('cotação aberta do agente com os mesmos itens é reenviada (não cria outra); sem vendedor, o PDF fica só com a empresa', async () => {
    mocks.quoteFind.mockReturnValue([{ _id: '0000000000000000000000f0', codigo: 'COT-000001', itens: [{ productId: 'p1', quantidade: 1 }] }])
    mocks.decideOwner.mockResolvedValue({ tipo: 'bolsao' })
    const result = await sendAgentQuote(input())
    expect(result).toEqual({ ok: true, quoteId: '0000000000000000000000f0', codigo: 'COT-000001' })
    expect(mocks.createQuote).not.toHaveBeenCalled()
    expect(mocks.sendQuoteFromAgent.mock.calls[0]![3].vendedor).toBeNull()
    expect(mocks.publish).not.toHaveBeenCalled()
  })

  it('contato sem cliente ou lead fora de Prospecção/Lead: não envia', async () => {
    expect(await sendAgentQuote(input({ conversation: conversation({ clientId: null }) }))).toMatchObject({ ok: false })
    mocks.openLead.mockResolvedValue({ _id: 'l1', etapa: 'venda_quente' })
    expect(await sendAgentQuote(input())).toMatchObject({ ok: false })
    expect(mocks.createQuote).not.toHaveBeenCalled()
  })

  it('falha no envio volta como erro (quem chama passa ao vendedor), sem pílula', async () => {
    mocks.sendQuoteFromAgent.mockRejectedValue(new Error('A janela de 24 h deste contato está fechada.'))
    expect(await sendAgentQuote(input())).toEqual({ ok: false, error: 'A janela de 24 h deste contato está fechada.' })
    expect(mocks.event).not.toHaveBeenCalled()
  })
})
