import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({
  requireCompany: vi.fn(),
  leadFindOne: vi.fn(),
  quoteFindOne: vi.fn(),
  quoteFindById: vi.fn(),
  quoteUpdateOne: vi.fn(),
  quoteFindOneAndUpdate: vi.fn(),
  offerFind: vi.fn(),
  productFind: vi.fn(),
  contactFindOne: vi.fn(),
  ensureConversation: vi.fn(),
  sendMessage: vi.fn(),
  uploadFile: vi.fn(),
  recordAudit: vi.fn(),
  publish: vi.fn(),
}))

const chain = (value: unknown) => {
  const query = { select: () => query, sort: () => query, limit: () => query, lean: () => Promise.resolve(value) }
  return query
}

vi.mock('@/lib/auth/server', () => ({ requireCompany: mocks.requireCompany }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), logger: { warn: vi.fn() }, loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/lib/pusher/channels', () => ({ publishCompanyEvent: mocks.publish, userChannel: vi.fn() }))
vi.mock('@/lib/storage/s3', () => ({ uploadFile: mocks.uploadFile, getFileUrl: vi.fn(async () => 'https://s3/assinada'), getFileBuffer: vi.fn(async () => Buffer.from('%PDF')) }))
vi.mock('@react-pdf/renderer', () => ({
  renderToBuffer: vi.fn(async () => Buffer.from('%PDF-cotacao')),
  StyleSheet: { create: (styles: unknown) => styles },
  Document: () => null,
  Page: () => null,
  View: () => null,
  Text: () => null,
  Image: () => null,
}))
vi.mock('@/features/proposals/pdf/render-proposal-pdf', () => ({ pdfBrandColor: () => '#000000', renderProposalPdf: vi.fn(), loadTemplateImage: vi.fn() }))
vi.mock('@/lib/db/models/Lead', () => ({ Lead: { findOne: (...a: unknown[]) => chain(mocks.leadFindOne(...a)), findById: () => chain({ _id: 'l1', filialId: null }) } }))
vi.mock('@/lib/db/models/Client', () => ({ Client: { findOne: () => chain({ _id: 'c0000000000000000000000c', razaoSocial: 'Auto Center', documento: '12345678000190', filialId: '111111111111111111111111' }) } }))
vi.mock('@/lib/db/models/Branch', () => ({ Branch: { findOne: () => chain({ nome: 'Maringá Centro' }) } }))
vi.mock('@/lib/db/models/User', () => ({ User: { findById: () => chain({ nome: 'Ana Ribeiro', email: 'ana@exemplo.com', telefone: '(44) 99644-1020' }) } }))
vi.mock('@/lib/db/models/Contact', () => ({ Contact: { findOne: (...a: unknown[]) => chain(mocks.contactFindOne(...a)) } }))
vi.mock('@/lib/db/models/Offer', () => ({ Offer: { find: (...a: unknown[]) => chain(mocks.offerFind(...a)) } }))
// Empresa sem condições além do à vista: o documento sai sem parcelado (#267).
vi.mock('@/lib/db/models/PaymentCondition', () => ({ PaymentCondition: { find: () => ({ sort: () => ({ select: () => ({ lean: () => Promise.resolve([]) }) }) }) } }))
vi.mock('@/lib/db/models/Product', () => ({ Product: { find: (...a: unknown[]) => chain(mocks.productFind(...a)) } }))
vi.mock('@/lib/db/models/Proposal', () => ({ Proposal: { aggregate: vi.fn(async () => []) } }))
vi.mock('@/lib/db/models/Quote', () => ({
  Quote: {
    findOne: (...a: unknown[]) => chain(mocks.quoteFindOne(...a)),
    findById: (...a: unknown[]) => chain(mocks.quoteFindById(...a)),
    findOneAndUpdate: (...a: unknown[]) => chain(mocks.quoteFindOneAndUpdate(...a)),
    updateOne: mocks.quoteUpdateOne,
  },
}))
vi.mock('@/features/conversations/services/send-service', () => ({ ensureContactConversation: mocks.ensureConversation, sendMessage: mocks.sendMessage }))
// Número do envio (ZC-37): a regra tem teste próprio em document-sending.test.ts.
vi.mock('@/features/sales-settings/services/document-sending-service', () => ({ documentNumberFor: vi.fn(async () => 'abababababababababababab') }))
vi.mock('@/features/conversations/services/template-service', () => ({ findSendableTemplate: vi.fn() }))
vi.mock('@/features/conversations/services/contact-opt-out', () => ({ isOptedOut: vi.fn(async () => false), optedOutContactIds: vi.fn(async () => new Set()) }))
vi.mock('@/features/products/services/product-image', () => ({ productImageUrl: vi.fn(async () => null) }))

import { POST as sendRoute } from '@/app/api/[slug]/leads/[id]/quotes/[quoteId]/send/route'
import { POST as repriceRoute } from '@/app/api/[slug]/leads/[id]/quotes/[quoteId]/reprice/route'
import { applyQuoteDeliveryStatus, sendQuote, sendQuoteFromAgent } from '@/features/funnel/services/quote-send-service'
import { quoteRepricePreview, repriceQuote } from '@/features/funnel/services/quote-reprice-service'
import { AuthorizationError } from '@/lib/auth/errors'
import { companyCtx, IDS } from '../../helpers/auth'

const LEAD = '0000000000000000000000a1'
const QUOTE = 'b0000000000000000000000b'
const OFFER = 'f0000000000000000000000f'
const PRODUCT = 'd0000000000000000000000d'
const CONTACT = 'c1000000000000000000000c'
const MESSAGE = 'a3000000000000000000000a'
const DAY = 24 * 60 * 60 * 1000

const quote = (over: Record<string, unknown> = {}) => ({
  _id: QUOTE, leadId: LEAD, clientId: 'c0000000000000000000000c', codigo: 'COT-000045', status: 'aberta', total: 340, envios: [],
  itens: [{ _id: 'i1', productId: PRODUCT, offerId: OFFER, offerItemId: 'oi1', ofertaNome: 'Queima', descricao: 'PNEU-1 · Pneu', unidade: 'un', quantidade: 4, precoTabela: 100, pisoPreco: 85, precoUnitario: 85, subtotal: 340 }],
  ...over,
})
const offer = (fim: Date | null) => ({ _id: OFFER, nome: 'Queima', ativa: true, vigencia: { inicio: new Date(0), fim }, filiais: 'todas', itens: [{ _id: 'oi1', productId: PRODUCT, desconto: { tipo: 'percentual', valor: 15 } }] })
const openConversation = (over: Record<string, unknown> = {}) => ({ _id: 'a4000000000000000000000a', janelaExpiraEm: new Date(Date.now() + 3_600_000), responsavelId: IDS.user, ...over })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.leadFindOne.mockReturnValue({ _id: LEAD, clientId: 'c0000000000000000000000c', filialId: IDS.branch1, etapa: 'venda_quente' })
  mocks.quoteFindOne.mockReturnValue(quote())
  mocks.quoteFindById.mockReturnValue(quote({ envios: [{ _id: 's1', status: 'enviada', em: new Date(), contatoNome: 'Marcos', telefone: '55', tipo: 'documento', conversationId: 'cv', pdf: { fileName: 'Cotacao-COT-000045.pdf' } }] }))
  mocks.offerFind.mockReturnValue([offer(new Date(Date.now() + 10 * DAY))])
  mocks.contactFindOne.mockReturnValue({ _id: CONTACT, nome: 'Marcos Oliveira', celular: '5544998123344' })
  mocks.ensureConversation.mockResolvedValue(openConversation())
  mocks.sendMessage.mockResolvedValue({ id: MESSAGE, status: 'enviada' })
  mocks.quoteUpdateOne.mockResolvedValue({ modifiedCount: 1 })
})

describe('envio direto da cotação (RN-045 a RN-051)', () => {
  it('janela aberta: novo PDF no storage da empresa, documento pela conversa e o envio guardado com o prazo', async () => {
    const { quote: dto } = await sendQuote(companyCtx(['vendedor']), LEAD, QUOTE, { contactId: CONTACT, legenda: 'Segue a cotação', prazoDias: 5, observacao: 'Frete incluso' })
    expect(mocks.uploadFile.mock.calls[0]![0]).toMatch(new RegExp(`^companies/${IDS.companyA}/quotes/${QUOTE}/.*Cotacao-COT-000045\\.pdf$`))
    expect(mocks.sendMessage.mock.calls[0]![2]).toMatchObject({ tipo: 'media', mediaType: 'document', fileName: 'Cotacao-COT-000045.pdf', legenda: 'Segue a cotação' })
    expect(mocks.quoteUpdateOne).toHaveBeenCalledWith(expect.anything(), { $push: { envios: expect.objectContaining({ prazoDias: 5, observacao: 'Frete incluso', status: 'enviada', contatoNome: 'Marcos Oliveira', validaAte: expect.any(Date) }) } })
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'Cotacao', acao: 'ENVIAR' }))
    expect(dto.envios).toHaveLength(1)
    // Enviar não mexe no funil nem na cotação (RN-050).
    expect(mocks.quoteFindOneAndUpdate).not.toHaveBeenCalled()
  })

  it('prazo além do fim da oferta é recusado com o máximo (MSG-055)', async () => {
    mocks.offerFind.mockReturnValue([offer(new Date(Date.now() + 3 * DAY + 3_600_000))])
    await expect(sendQuote(companyCtx(['vendedor']), LEAD, QUOTE, { contactId: CONTACT, prazoDias: 10 })).rejects.toMatchObject({ status: 422, code: 'VALIDITY_EXCEEDS_OFFER', details: { maxDias: 3 } })
    expect(mocks.uploadFile).not.toHaveBeenCalled()
    expect(mocks.sendMessage).not.toHaveBeenCalled()
  })

  it('oferta encerrada bloqueia o envio, mesmo sem prazo (D3)', async () => {
    mocks.offerFind.mockReturnValue([offer(new Date(Date.now() - 60_000))])
    await expect(sendQuote(companyCtx(['vendedor']), LEAD, QUOTE, { contactId: CONTACT })).rejects.toMatchObject({ status: 422, code: 'OFFER_ENDED' })
    expect(mocks.sendMessage).not.toHaveBeenCalled()
  })

  it('regressão: oferta só da filial da venda vale para a cotação dela, mesmo com o cliente em outra filial', async () => {
    // Cliente na filial 1; a cotação vende pela filial 2, e a oferta só vale na filial 2.
    mocks.offerFind.mockReturnValue([{ ...offer(new Date(Date.now() + 10 * DAY)), filiais: [IDS.branch2] }])
    mocks.quoteFindOne.mockReturnValue(quote({ filialVenda: { filialId: IDS.branch2, nome: 'Londrina', uf: 'PR' } }))
    await expect(sendQuote(companyCtx(['vendedor']), LEAD, QUOTE, { contactId: CONTACT })).resolves.toBeTruthy()
    // Cotação antiga, sem filial da venda: vale a filial do cliente, onde a oferta não vale.
    mocks.quoteFindOne.mockReturnValue(quote())
    await expect(sendQuote(companyCtx(['vendedor']), LEAD, QUOTE, { contactId: CONTACT })).rejects.toMatchObject({ status: 422, code: 'OFFER_ENDED' })
  })

  it('conversa sem responsável e sem permissão de assumir: envio bloqueado (MSG-058)', async () => {
    mocks.ensureConversation.mockResolvedValue(openConversation({ responsavelId: null }))
    await expect(sendQuote(companyCtx(['diretoria']), LEAD, QUOTE, { contactId: CONTACT })).rejects.toMatchObject({ status: 403, code: 'TAKE_REQUIRED', message: expect.stringContaining('está sem responsável') })
    expect(mocks.uploadFile).not.toHaveBeenCalled()
    expect(mocks.sendMessage).not.toHaveBeenCalled()
  })

  it('lead perdido e cotação cancelada não são enviados (RN-052, MSG-049)', async () => {
    mocks.leadFindOne.mockReturnValue({ _id: LEAD, clientId: 'c0000000000000000000000c', filialId: IDS.branch1, etapa: 'perdido' })
    await expect(sendQuote(companyCtx(['vendedor']), LEAD, QUOTE, { contactId: CONTACT })).rejects.toMatchObject({ status: 409, code: 'LEAD_LOST_READ_ONLY' })
    mocks.leadFindOne.mockReturnValue({ _id: LEAD, clientId: 'c0000000000000000000000c', filialId: IDS.branch1, etapa: 'venda_quente' })
    mocks.quoteFindOne.mockReturnValue(quote({ status: 'cancelada' }))
    await expect(sendQuote(companyCtx(['vendedor']), LEAD, QUOTE, { contactId: CONTACT })).rejects.toMatchObject({ status: 409, code: 'QUOTE_NOT_SENDABLE' })
  })

  it('rota: slug inexistente → 404; sem quotes.send → 403', async () => {
    const req = () => new NextRequest('http://x', { method: 'POST', body: JSON.stringify({ contactId: CONTACT }) })
    const params = { params: Promise.resolve({ slug: 'acme', id: LEAD, quoteId: QUOTE }) }
    mocks.requireCompany.mockRejectedValueOnce(new AuthorizationError(404))
    expect((await sendRoute(req(), params)).status).toBe(404)
    mocks.requireCompany.mockResolvedValueOnce(companyCtx(['diretoria']))
    expect((await sendRoute(req(), params)).status).toBe(403)
  })

  it('situação do envio pelos eventos do WhatsApp só avança; falha não rebaixa', async () => {
    mocks.quoteFindOne.mockReturnValue({ _id: QUOTE, leadId: LEAD, envios: [{ messageId: MESSAGE, status: 'entregue' }] })
    await applyQuoteDeliveryStatus({ _id: MESSAGE as never, companyId: IDS.companyA as never, status: 'lida' })
    expect(mocks.quoteUpdateOne).toHaveBeenCalledWith(expect.objectContaining({ 'envios.messageId': MESSAGE }), { $set: { 'envios.$.status': 'lida' } })
    mocks.quoteUpdateOne.mockClear()
    await applyQuoteDeliveryStatus({ _id: MESSAGE as never, companyId: IDS.companyA as never, status: 'falha' })
    expect(mocks.quoteUpdateOne).not.toHaveBeenCalled()
  })
})

describe('envio da cotação pelo Agente Vendedor', () => {
  const agentInput = (over: Record<string, unknown> = {}) => ({
    conversation: openConversation({ contactId: CONTACT, responsavelId: null }) as never,
    prazoDias: 10,
    vendedor: { nome: 'Ana Ribeiro', telefone: '', email: '' },
    autorNome: 'Agente Atendente (Rian)',
    deliver: vi.fn(async () => ({ messageId: MESSAGE, status: 'enviada' as const })),
    ...over,
  })

  it('PDF guardado e copiado para a conversa, entregue pelo agente (sem assumir) e o envio sem usuário; prazo além da oferta vira o fim dela', async () => {
    mocks.offerFind.mockReturnValue([offer(new Date(Date.now() + 3 * DAY + 3_600_000))])
    const input = agentInput()
    await sendQuoteFromAgent(companyCtx(['vendedor']), LEAD, QUOTE, input)
    expect(mocks.uploadFile).toHaveBeenCalledTimes(2)
    expect(input.deliver.mock.calls[0]![0]).toMatchObject({ fileName: 'Cotacao-COT-000045.pdf', storageKey: expect.stringContaining('a4000000000000000000000a') })
    expect(mocks.sendMessage).not.toHaveBeenCalled()
    expect(mocks.ensureConversation).not.toHaveBeenCalled()
    expect(mocks.quoteUpdateOne).toHaveBeenCalledWith(expect.anything(), { $push: { envios: expect.objectContaining({ userId: null, userNome: 'Agente Atendente (Rian)', prazoDias: 3, tipo: 'documento', status: 'enviada' }) } })
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'Cotacao', acao: 'ENVIAR', depois: expect.objectContaining({ origem: 'agente' }) }))
  })

  it('janela de 24 h fechada: não gera nem envia', async () => {
    const input = agentInput({ conversation: openConversation({ contactId: CONTACT, janelaExpiraEm: new Date(Date.now() - 60_000) }) })
    await expect(sendQuoteFromAgent(companyCtx(['vendedor']), LEAD, QUOTE, input)).rejects.toMatchObject({ status: 409 })
    expect(mocks.uploadFile).not.toHaveBeenCalled()
    expect(input.deliver).not.toHaveBeenCalled()
  })
})

describe('"Atualizar preços" de oferta encerrada (D3)', () => {
  beforeEach(() => {
    // 1ª consulta: ofertas dos itens (encerrada); 2ª: ofertas cotáveis agora (nenhuma) → tabela.
    mocks.offerFind.mockImplementation((filter: Record<string, unknown>) => (filter._id ? [offer(new Date(Date.now() - 60_000))] : []))
    mocks.productFind.mockReturnValue([{ _id: PRODUCT, sku: 'PNEU-1', nome: 'Pneu', precos: [{ uf: '*', vigenteDesde: new Date(0), valores: { a_vista: 100 } }], ativo: true }])
  })

  it('prévia mostra o antes e depois; aplicar grava o preço vigente como piso e audita', async () => {
    const preview = await quoteRepricePreview(companyCtx(['vendedor']), LEAD, QUOTE)
    expect(preview).toMatchObject({ alteracoes: [{ itemId: 'i1', precoAnterior: 85, precoNovo: 100, motivo: 'Oferta encerrada · preço de tabela' }], totalAnterior: 340, totalNovo: 400, semPreco: [] })
    expect(mocks.quoteFindOneAndUpdate).not.toHaveBeenCalled()

    mocks.quoteFindOneAndUpdate.mockImplementation((_f: unknown, update: { $set: Record<string, unknown> }) => quote({ ...update.$set }))
    await repriceQuote(companyCtx(['vendedor']), LEAD, QUOTE)
    expect(mocks.quoteFindOneAndUpdate.mock.calls[0]![1].$set).toMatchObject({ total: 400, itensAlteradosEm: expect.any(Date), itens: [expect.objectContaining({ offerId: null, pisoPreco: 100, precoUnitario: 100 })] })
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'Cotacao', acao: 'ATUALIZAR', depois: expect.objectContaining({ origem: 'oferta_encerrada' }) }))
  })

  it('regressão: com a filial da venda ≠ filial do cliente, oferta exclusiva dela segue vigente e nada muda de preço', async () => {
    // Cliente na filial 1; a cotação vende pela filial 2, onde a oferta vale (e é a cotável agora).
    const branchOffer = { ...offer(new Date(Date.now() + 10 * DAY)), filiais: [IDS.branch2] }
    mocks.offerFind.mockReturnValue([branchOffer])
    mocks.quoteFindOne.mockReturnValue(quote({ filialVenda: { filialId: IDS.branch2, nome: 'Londrina', uf: 'PR' } }))
    const preview = await quoteRepricePreview(companyCtx(['vendedor']), LEAD, QUOTE)
    expect(preview).toMatchObject({ alteracoes: [], semPreco: [] })
    await repriceQuote(companyCtx(['vendedor']), LEAD, QUOTE)
    expect(mocks.quoteFindOneAndUpdate).not.toHaveBeenCalled()
    expect(mocks.recordAudit).not.toHaveBeenCalled()
  })

  it('rota: slug inexistente → 404; Diretoria (sem quotes.edit) → 403', async () => {
    const params = { params: Promise.resolve({ slug: 'acme', id: LEAD, quoteId: QUOTE }) }
    mocks.requireCompany.mockRejectedValueOnce(new AuthorizationError(404))
    expect((await repriceRoute(new NextRequest('http://x', { method: 'POST' }), params)).status).toBe(404)
    mocks.requireCompany.mockResolvedValueOnce(companyCtx(['diretoria']))
    expect((await repriceRoute(new NextRequest('http://x', { method: 'POST' }), params)).status).toBe(403)
  })
})
