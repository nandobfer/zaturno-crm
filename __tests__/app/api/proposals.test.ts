import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({
  requireCompany: vi.fn(),
  leadFindOne: vi.fn(),
  quoteFindOne: vi.fn(),
  quoteFind: vi.fn(),
  quoteFindOneAndUpdate: vi.fn(),
  proposalFindOneAndUpdate: vi.fn(),
  pricing: vi.fn(),
  templateFindOne: vi.fn(),
  contactFindOne: vi.fn(),
  proposalFindOne: vi.fn(),
  proposalSave: vi.fn(),
  proposalUpdateMany: vi.fn(),
  proposalUpdateOne: vi.fn(),
  proposalFindById: vi.fn(),
  nextSequence: vi.fn(),
  uploadFile: vi.fn(),
  getFileBuffer: vi.fn(),
  renderPdf: vi.fn(),
  recordAudit: vi.fn(),
  publish: vi.fn(),
  ensureConversation: vi.fn(),
  sendMessage: vi.fn(),
  findSendableTemplate: vi.fn(),
  offerFind: vi.fn(),
  bestOffers: vi.fn(),
  claimSale: vi.fn(),
}))

const chain = (value: unknown) => {
  const query = { select: () => query, sort: () => query, limit: () => query, lean: () => Promise.resolve(value) }
  return query
}
// Como o Mongo: `.select("a b")` devolve só esses campos (e `_id`). Pega consulta que esquece um campo.
const projected = (value: unknown) => {
  let fields: string[] | null = null
  const query = {
    select: (spec: unknown) => {
      if (typeof spec === 'string' && !spec.includes('-')) fields = spec.split(/\s+/).filter(Boolean)
      return query
    },
    sort: () => query,
    limit: () => query,
    lean: () => {
      if (!fields || !value || typeof value !== 'object') return Promise.resolve(value)
      const row = value as Record<string, unknown>
      return Promise.resolve(Object.fromEntries(Object.entries(row).filter(([key]) => key === '_id' || fields!.includes(key))))
    },
  }
  return query
}

vi.mock('@/lib/auth/server', () => ({ requireCompany: mocks.requireCompany }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), logger: { warn: vi.fn() }, loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/lib/pusher/channels', () => ({ publishCompanyEvent: mocks.publish, userChannel: vi.fn() }))
vi.mock('@/lib/storage/s3', () => ({ uploadFile: mocks.uploadFile, getFileUrl: vi.fn(async () => 'https://s3/assinada'), getFileBuffer: mocks.getFileBuffer }))
vi.mock('@/lib/db/models/Counter', () => ({ nextSequence: mocks.nextSequence }))
vi.mock('@/lib/db/models/Lead', () => ({ Lead: { findOne: (...a: unknown[]) => chain(mocks.leadFindOne(...a)) } }))
vi.mock('@/lib/db/models/Client', () => ({ Client: { findOne: () => chain({ _id: 'c0000000000000000000000c', razaoSocial: 'Auto Center Bom Jesus Ltda', documento: '12345678000190', filialId: '111111111111111111111111' }), exists: vi.fn() } }))
vi.mock('@/lib/db/models/Branch', () => ({ Branch: { findOne: () => chain({ nome: 'Maringá Centro' }) } }))
vi.mock('@/lib/db/models/User', () => ({ User: { findById: () => chain({ nome: 'Ana Ribeiro', email: 'ana@exemplo.com', telefone: '(44) 99644-1020' }) } }))
vi.mock('@/lib/db/models/Quote', () => ({
  Quote: {
    findOne: (...a: unknown[]) => projected(mocks.quoteFindOne(...a)),
    find: (...a: unknown[]) => chain(mocks.quoteFind(...a)),
    findOneAndUpdate: (...a: unknown[]) => chain(mocks.quoteFindOneAndUpdate(...a)),
  },
}))
// Preço vigente de cada produto (revalidação da nova versão de proposta vencida).
vi.mock('@/features/funnel/services/quote-pricing', () => ({
  activeProducts: vi.fn(async () => new Map([['p1', { _id: 'p1', preco: 3100 }]])),
  bestQuotableOffers: (...a: unknown[]) => mocks.bestOffers(...a),
  quotePriceOf: (...a: unknown[]) => mocks.pricing(...a),
}))
vi.mock('@/lib/db/models/Offer', () => ({ Offer: { find: (...a: unknown[]) => chain(mocks.offerFind(...a)) } }))
// Empresa sem condições além do à vista: o documento sai sem parcelado (#267).
vi.mock('@/lib/db/models/PaymentCondition', () => ({ PaymentCondition: { find: () => ({ sort: () => ({ select: () => ({ lean: () => Promise.resolve([]) }) }) }) } }))
vi.mock('@/lib/db/models/ProposalCategory', () => ({
  ProposalCategory: { find: () => chain([{ _id: 'ca0000000000000000000001', nome: 'Orçamentos', titulo: 'Orçamento', artigo: 'o', ordem: 0 }]), updateOne: vi.fn() },
}))
vi.mock('@/lib/db/models/ProposalTemplate', () => ({ ProposalTemplate: { findOne: (...a: unknown[]) => chain(mocks.templateFindOne(...a)), find: () => chain([]) } }))
vi.mock('@/lib/db/models/Contact', () => ({ Contact: { findOne: (...a: unknown[]) => chain(mocks.contactFindOne(...a)), find: () => chain([]) } }))
vi.mock('@/lib/db/models/Conversation', () => ({ Conversation: { find: () => chain([]) } }))
vi.mock('@/lib/db/models/Proposal', () => {
  function Proposal(this: Record<string, unknown>, data: Record<string, unknown>) {
    Object.assign(this, data, { createdAt: new Date() })
  }
  Proposal.prototype.set = vi.fn()
  Proposal.prototype.save = function () {
    return mocks.proposalSave(this)
  }
  Proposal.prototype.toObject = function () {
    return { ...this }
  }
  Object.assign(Proposal, {
    findOne: (...a: unknown[]) => chain(mocks.proposalFindOne(...a)),
    findById: (...a: unknown[]) => chain(mocks.proposalFindById(...a)),
    find: () => chain([]),
    findOneAndUpdate: (...a: unknown[]) => chain(mocks.proposalFindOneAndUpdate(...a)),
    updateMany: mocks.proposalUpdateMany,
    updateOne: mocks.proposalUpdateOne,
  })
  return { Proposal }
})
vi.mock('@/features/proposals/pdf/render-proposal-pdf', () => ({
  renderProposalPdf: mocks.renderPdf,
  loadTemplateImage: vi.fn(async () => null),
  pdfBrandColor: () => '#000000',
}))
vi.mock('@/features/offers/services/offer-dto', () => ({ branchNames: vi.fn(async () => new Map()) }))
vi.mock('@/features/products/services/product-image', () => ({ productImageUrl: vi.fn(async () => null) }))
vi.mock('@/features/conversations/services/send-service', () => ({ ensureContactConversation: mocks.ensureConversation, sendMessage: mocks.sendMessage }))
// Número do envio (ZC-37): a regra tem teste próprio em document-sending.test.ts.
vi.mock('@/features/sales-settings/services/document-sending-service', () => ({ documentNumberFor: vi.fn(async () => 'abababababababababababab') }))
vi.mock('@/features/conversations/services/template-service', () => ({ findSendableTemplate: mocks.findSendableTemplate }))
vi.mock('@/features/clients/services/client-owner-sale', () => ({ claimClientOnSale: mocks.claimSale }))
vi.mock('@/features/conversations/services/contact-opt-out', () => ({ isOptedOut: vi.fn(async () => false), optedOutContactIds: vi.fn(async () => new Set()) }))

import * as proposalsRoute from '@/app/api/[slug]/leads/[id]/proposals/route'
import { POST as sendRoute } from '@/app/api/[slug]/leads/[id]/proposals/[proposalId]/send/route'
import { emitProposal, listLeadProposals, proposalPreviewContext, setProposalResult, undoProposalResult } from '@/features/proposals/services/proposal-service'
import { applyProposalDeliveryStatus, sendProposal } from '@/features/proposals/services/proposal-send-service'
import { AuthorizationError } from '@/lib/auth/errors'
import { companyCtx, IDS } from '../../helpers/auth'

const LEAD = '0000000000000000000000a1'
const QUOTE = 'b0000000000000000000000b'
const TEMPLATE = 'e0000000000000000000000e'
const CONTACT = 'c1000000000000000000000c'
const PROPOSAL = 'a2000000000000000000000a'
const MESSAGE = 'a3000000000000000000000a'
const quote = (over: Record<string, unknown> = {}) => ({
  _id: QUOTE,
  status: 'aberta',
  total: 340,
  itens: [{ _id: 'i1', descricao: 'PNEU-1 · Pneu', unidade: 'un', quantidade: 4, precoTabela: 100, precoUnitario: 85, subtotal: 340, ofertaNome: 'Queima' }],
  ...over,
})
const template = { _id: TEMPLATE, nome: 'Proposta padrão', filialId: null, texto: 'Olá, {{contato.nome}}\n{{itens}}', validadeDias: 7, pagamento: 'PIX', imagem: null }
const emitInput = { quoteId: QUOTE, templateId: TEMPLATE, texto: 'Olá, {{contato.nome}}\n\n{{itens}}', validadeDias: 7, pagamento: 'PIX' }
const DAY = 24 * 60 * 60 * 1000
const proposal = (over: Record<string, unknown> = {}) => ({
  _id: PROPOSAL, leadId: LEAD, clientId: 'c0000000000000000000000c', quoteId: QUOTE, filialId: IDS.branch1, numero: '000124', versao: 1, templateNome: 'Proposta padrão',
  status: 'emitida', substituidaEm: null, canceladaEm: null, resposta: { situacao: 'sem_resposta' }, createdAt: new Date(Date.now() - DAY),
  total: 340, economia: 60, validaAte: new Date(Date.now() + 7 * DAY), envios: [], pdf: { key: 'companies/a/proposals/p/Proposta-000124-v1.pdf', fileName: 'Proposta-000124-v1.pdf', size: 1000, sha256: 'x' },
  ...over,
})
const conversation = (janela: Date | null) => ({ _id: 'a4000000000000000000000a', janelaExpiraEm: janela })

// Filial da venda ≠ filial do cliente: o cliente é da filial 1 (mock do Client); a
// cotação vende pela filial 2, e a oferta do item só vale na filial 2.
const SALE_BRANCH = { filialId: IDS.branch2, nome: 'Londrina', uf: 'PR' }
const OFFER_ID = 'f0000000000000000000000f'
const saleBranchQuote = (filialVenda: typeof SALE_BRANCH | null) =>
  quote({
    filialVenda,
    itens: [{ _id: 'i1', productId: 'p1', offerId: OFFER_ID, offerItemId: 'oi1', ofertaNome: 'Queima Londrina', descricao: 'PNEU-1 · Pneu', unidade: 'un', quantidade: 4, precoTabela: 100, pisoPreco: 85, precoUnitario: 85, subtotal: 340 }],
  })
const saleBranchOffer = () => ({ _id: OFFER_ID, nome: 'Queima Londrina', ativa: true, vigencia: { inicio: new Date(0), fim: new Date(Date.now() + 30 * DAY) }, filiais: [IDS.branch2], itens: [{ _id: 'oi1', productId: 'p1' }] })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.bestOffers.mockResolvedValue(new Map())
  mocks.leadFindOne.mockReturnValue({ _id: LEAD, clientId: 'c0000000000000000000000c', filialId: IDS.branch1, responsavelId: null, etapa: 'venda_quente' })
  mocks.quoteFindOne.mockReturnValue(quote())
  mocks.quoteFind.mockReturnValue([{ _id: QUOTE, status: 'aberta', itensAlteradosEm: new Date(Date.now() - 2 * DAY) }])
  mocks.pricing.mockReturnValue({ preco: 3100, oferta: null })
  mocks.templateFindOne.mockReturnValue(template)
  mocks.contactFindOne.mockReturnValue({ _id: CONTACT, nome: 'Marcos Oliveira', celular: '5544998123344' })
  mocks.proposalFindOne.mockReturnValue(null)
  mocks.nextSequence.mockResolvedValue(124)
  mocks.renderPdf.mockResolvedValue({ buffer: Buffer.from('%PDF'), size: 4, sha256: 'abc' })
  mocks.getFileBuffer.mockResolvedValue(Buffer.from('%PDF'))
  mocks.proposalUpdateOne.mockResolvedValue({ modifiedCount: 1 })
  mocks.proposalFindById.mockImplementation(() => proposal())
  mocks.sendMessage.mockResolvedValue({ id: MESSAGE, status: 'enviada', erro: null })
  mocks.offerFind.mockReturnValue([])
})

describe('emitir proposta', () => {
  it('primeira proposta da cotação: número sequencial da empresa, v1, PDF no storage da empresa', async () => {
    const dto = await emitProposal(companyCtx(['vendedor']), LEAD, emitInput)
    expect(mocks.nextSequence).toHaveBeenCalledWith(`proposal:${IDS.companyA}`)
    expect(dto).toMatchObject({ numero: '000124', versao: 1, status: 'emitida', substituida: false, total: 340, economia: 60, fileName: 'Orcamento-000124-v1.pdf' })
    expect(dto.categoria).toEqual({ nome: 'Orçamentos', titulo: 'Orçamento', artigo: 'o' })
    expect(mocks.renderPdf.mock.calls[0]![0]).toMatchObject({ titulo: 'Orçamento', artigo: 'o' })
    expect(mocks.uploadFile.mock.calls[0]![0]).toMatch(new RegExp(`^companies/${IDS.companyA}/proposals/`))
    expect(mocks.renderPdf.mock.calls[0]![0].variaveis['contato.nome']).toBe('Marcos Oliveira')
    expect(mocks.proposalUpdateMany).not.toHaveBeenCalled()
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'Proposta', acao: 'EMITIR' }))
    expect(mocks.publish).toHaveBeenCalledWith(expect.objectContaining({ event: 'lead-updated' }))
  })

  it('mesma cotação de novo: mesmo número, versão seguinte e a anterior fica substituída', async () => {
    mocks.proposalFindOne.mockReturnValue({ numero: '000118', versao: 2 })
    const dto = await emitProposal(companyCtx(['vendedor']), LEAD, emitInput)
    expect(dto).toMatchObject({ numero: '000118', versao: 3, fileName: 'Orcamento-000118-v3.pdf' })
    expect(mocks.nextSequence).not.toHaveBeenCalled()
    expect(mocks.proposalUpdateMany).toHaveBeenCalledWith(expect.objectContaining({ quoteId: expect.anything(), substituidaEm: null }), { $set: { substituidaEm: expect.any(Date) } })
  })

  it('cotação fechada (409) e modelo de outra filial (404) não geram proposta', async () => {
    mocks.quoteFindOne.mockReturnValue(quote({ status: 'aceita' }))
    await expect(emitProposal(companyCtx(['vendedor']), LEAD, emitInput)).rejects.toMatchObject({ status: 409, code: 'QUOTE_CLOSED' })
    mocks.quoteFindOne.mockReturnValue(quote())
  mocks.quoteFind.mockReturnValue([{ _id: QUOTE, status: 'aberta', itensAlteradosEm: new Date(Date.now() - 2 * DAY) }])
  mocks.pricing.mockReturnValue({ preco: 3100, oferta: null })
    mocks.templateFindOne.mockReturnValue(null)
    await expect(emitProposal(companyCtx(['vendedor']), LEAD, emitInput)).rejects.toMatchObject({ status: 404, code: 'TEMPLATE_NOT_AVAILABLE' })
    expect(mocks.uploadFile).not.toHaveBeenCalled()
  })

  it('validade e pagamento vêm da geração: o modelo não limita mais a validade (D1)', async () => {
    await expect(emitProposal(companyCtx(['vendedor']), LEAD, { ...emitInput, validadeDias: 30 })).resolves.toMatchObject({ versao: 1 })
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ acao: 'EMITIR', depois: expect.objectContaining({ validadeDias: 30, pagamento: 'PIX' }) }))
  })

  it('validade além do fim da oferta de um item é recusada com o máximo; dentro da janela gera (D3)', async () => {
    const fim = new Date(Date.now() + 3 * DAY + 3_600_000)
    mocks.quoteFindOne.mockReturnValue(quote({ itens: [{ _id: 'i1', productId: 'p1', offerId: 'f0000000000000000000000f', offerItemId: 'oi1', ofertaNome: 'Queima', descricao: 'PNEU-1 · Pneu', unidade: 'un', quantidade: 4, precoTabela: 100, precoUnitario: 85, subtotal: 340 }] }))
    mocks.offerFind.mockReturnValue([{ _id: 'f0000000000000000000000f', nome: 'Queima', ativa: true, vigencia: { inicio: new Date(0), fim }, filiais: 'todas', itens: [{ _id: 'oi1', productId: 'p1' }] }])
    const error = await emitProposal(companyCtx(['vendedor']), LEAD, { ...emitInput, validadeDias: 7 }).catch((reason: unknown) => reason)
    expect(error).toMatchObject({ status: 422, code: 'VALIDITY_EXCEEDS_OFFER', details: { maxDias: 3, ofertaNome: 'Queima' } })
    expect((error as Error).message).toContain('Reduza o prazo, atualize o preço ou remova o produto')
    expect(mocks.uploadFile).not.toHaveBeenCalled()
    await expect(emitProposal(companyCtx(['vendedor']), LEAD, { ...emitInput, validadeDias: 3 })).resolves.toMatchObject({ versao: 1 })
  })

  it('oferta encerrada depois da inclusão bloqueia a geração com as saídas (D3)', async () => {
    mocks.quoteFindOne.mockReturnValue(quote({ itens: [{ _id: 'i1', productId: 'p1', offerId: 'f0000000000000000000000f', offerItemId: 'oi1', ofertaNome: 'Queima', descricao: 'PNEU-1 · Pneu', unidade: 'un', quantidade: 4, precoTabela: 100, precoUnitario: 85, subtotal: 340 }] }))
    mocks.offerFind.mockReturnValue([{ _id: 'f0000000000000000000000f', nome: 'Queima', ativa: true, vigencia: { inicio: new Date(0), fim: new Date(Date.now() - 60_000) }, filiais: 'todas', itens: [{ _id: 'oi1', productId: 'p1' }] }])
    const error = await emitProposal(companyCtx(['vendedor']), LEAD, emitInput).catch((reason: unknown) => reason)
    expect(error).toMatchObject({ status: 422, code: 'OFFER_ENDED', details: { itens: [{ itemId: 'i1', ofertaNome: 'Queima' }] } })
    expect((error as Error).message).toContain('Atualize o preço ou remova o produto')
  })

  it('lead perdido: cotação só leitura, sem gerar proposta (RN-052)', async () => {
    mocks.leadFindOne.mockReturnValue({ _id: LEAD, clientId: 'c0000000000000000000000c', filialId: IDS.branch1, responsavelId: null, etapa: 'perdido' })
    await expect(emitProposal(companyCtx(['vendedor']), LEAD, emitInput)).rejects.toMatchObject({ status: 409, code: 'LEAD_LOST_READ_ONLY' })
  })

  it('nova versão de proposta vencida: mostra o antes e depois e só gera após confirmar (CA-027)', async () => {
    const vencida = { numero: '000123', versao: 1, validaAte: new Date(Date.now() - DAY), canceladaEm: null }
    mocks.proposalFindOne.mockReturnValue(vencida)
    mocks.quoteFindOne.mockReturnValue(
      quote({ total: 55800, itens: [{ _id: 'i1', productId: 'p1', offerId: 'o1', ofertaNome: 'Oferta B', descricao: 'PNEU-1 · Pneu', unidade: 'un', quantidade: 20, precoTabela: 3100, pisoPreco: 2790, precoUnitario: 2790, subtotal: 55800 }] }),
    )
    const error = await emitProposal(companyCtx(['vendedor']), LEAD, emitInput).catch((reason: unknown) => reason)
    expect(error).toMatchObject({ status: 409, code: 'PRICES_CHANGED' })
    expect((error as { details: unknown }).details).toMatchObject({
      revalidar: true,
      alteracoes: [{ precoAnterior: 2790, precoNovo: 3100, motivo: 'Oferta encerrada' }],
      totalAnterior: 55800,
      totalNovo: 62000,
    })
    expect(mocks.quoteFindOneAndUpdate).not.toHaveBeenCalled()
    expect(mocks.uploadFile).not.toHaveBeenCalled()

    mocks.quoteFindOneAndUpdate.mockImplementation((_filter: unknown, update: { $set: { itens: unknown[]; total: number } }) => quote({ itens: update.$set.itens, total: update.$set.total }))
    const dto = await emitProposal(companyCtx(['vendedor']), LEAD, { ...emitInput, confirmarPrecos: true })
    expect(mocks.quoteFindOneAndUpdate.mock.calls[0]![1].$set).toMatchObject({ total: 62000, itens: [expect.objectContaining({ precoUnitario: 3100, pisoPreco: 3100, offerId: null })] })
    expect(dto).toMatchObject({ numero: '000123', versao: 2, total: 62000 })
  })

  it('rota: slug inexistente → 404; Diretoria (sem proposals.create) → 403', async () => {
    const req = () => new NextRequest('http://x', { method: 'POST', body: JSON.stringify(emitInput) })
    const params = { params: Promise.resolve({ slug: 'acme', id: LEAD }) }
    mocks.requireCompany.mockRejectedValueOnce(new AuthorizationError(404))
    expect((await proposalsRoute.POST(req(), params)).status).toBe(404)
    mocks.requireCompany.mockResolvedValueOnce(companyCtx(['diretoria']))
    expect((await proposalsRoute.POST(req(), params)).status).toBe(403)
  })
})

describe('enviar proposta pelo WhatsApp', () => {
  beforeEach(() => mocks.proposalFindOne.mockReturnValue(proposal()))

  it('janela aberta: documento com legenda pela conversa, PDF copiado para a pasta da conversa; proposta vira Enviada', async () => {
    mocks.ensureConversation.mockResolvedValue(conversation(new Date(Date.now() + 3_600_000)))
    await sendProposal(companyCtx(['vendedor']), LEAD, PROPOSAL, { contactId: CONTACT, legenda: 'Segue a proposta' })
    // ZC-37: a conversa é a do contato no número resolvido pela configuração de envio.
    expect(mocks.ensureConversation).toHaveBeenCalledWith(expect.anything(), expect.any(String), 'abababababababababababab')
    const [, conversationId, message] = mocks.sendMessage.mock.calls[0]!
    expect(conversationId).toBe('a4000000000000000000000a')
    expect(message).toMatchObject({ tipo: 'media', mediaType: 'document', mimeType: 'application/pdf', fileName: 'Proposta-000124-v1.pdf', legenda: 'Segue a proposta' })
    expect(message.storageKey).toMatch(new RegExp(`^companies/${IDS.companyA}/conversations/a4000000000000000000000a/`))
    expect(mocks.proposalUpdateOne).toHaveBeenCalledWith(expect.anything(), { $push: { envios: expect.objectContaining({ tipo: 'documento', status: 'enviada', contatoNome: 'Marcos Oliveira' }) } })
    expect(mocks.proposalUpdateOne).toHaveBeenCalledWith(expect.objectContaining({ status: { $in: ['emitida'] } }), { $set: { status: 'enviada' } })
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'Proposta', acao: 'ENVIAR' }))
  })

  it('janela fechada sem template → 409; template sem cabeçalho de documento → 422', async () => {
    mocks.ensureConversation.mockResolvedValue(conversation(null))
    await expect(sendProposal(companyCtx(['vendedor']), LEAD, PROPOSAL, { contactId: CONTACT })).rejects.toMatchObject({ status: 409, code: 'WINDOW_CLOSED_TEMPLATE_REQUIRED' })
    mocks.findSendableTemplate.mockResolvedValue({ header: { format: 'IMAGE' } })
    const tpl = { templateId: 't1', templateName: 'proposta', language: 'pt_BR', parametros: {} }
    await expect(sendProposal(companyCtx(['vendedor']), LEAD, PROPOSAL, { contactId: CONTACT, template: tpl })).rejects.toMatchObject({ status: 422, code: 'TEMPLATE_NEEDS_DOCUMENT' })
    expect(mocks.sendMessage).not.toHaveBeenCalled()
  })

  it('janela fechada com template de documento: o PDF vai no cabeçalho', async () => {
    mocks.ensureConversation.mockResolvedValue(conversation(null))
    mocks.findSendableTemplate.mockResolvedValue({ header: { format: 'DOCUMENT' } })
    await sendProposal(companyCtx(['vendedor']), LEAD, PROPOSAL, { contactId: CONTACT, template: { templateId: 't1', templateName: 'proposta', language: 'pt_BR', parametros: { '1': 'Marcos' } } })
    expect(mocks.sendMessage.mock.calls[0]![2]).toMatchObject({ tipo: 'template', templateName: 'proposta', midiaCabecalho: { mimeType: 'application/pdf', fileName: 'Proposta-000124-v1.pdf' } })
  })

  it('versão substituída não é enviada (409)', async () => {
    mocks.proposalFindOne.mockReturnValue(proposal({ substituidaEm: new Date() }))
    await expect(sendProposal(companyCtx(['vendedor']), LEAD, PROPOSAL, { contactId: CONTACT })).rejects.toMatchObject({ status: 409, code: 'PROPOSAL_REPLACED' })
  })

  it('vencida não é enviada (CA-026); reprovada (CA-049, inclusive o valor antigo "recusada") e cancelada também não', async () => {
    mocks.ensureConversation.mockResolvedValue(conversation(new Date(Date.now() + 3_600_000)))
    mocks.proposalFindOne.mockReturnValue(proposal({ validaAte: new Date(Date.now() - DAY) }))
    await expect(sendProposal(companyCtx(['vendedor']), LEAD, PROPOSAL, { contactId: CONTACT })).rejects.toMatchObject({ status: 409, code: 'PROPOSAL_EXPIRED' })
    mocks.proposalFindOne.mockReturnValue(proposal({ resposta: { situacao: 'recusada', motivo: 'Preço acima do esperado' } }))
    await expect(sendProposal(companyCtx(['vendedor']), LEAD, PROPOSAL, { contactId: CONTACT })).rejects.toMatchObject({
      code: 'PROPOSAL_REJECTED',
      message: 'Proposta nº 000124 v1 foi reprovada pelo cliente. Gere uma nova versão para enviar.',
    })
    mocks.proposalFindOne.mockReturnValue(proposal({ canceladaEm: new Date() }))
    await expect(sendProposal(companyCtx(['vendedor']), LEAD, PROPOSAL, { contactId: CONTACT })).rejects.toMatchObject({ code: 'PROPOSAL_CANCELLED' })
    expect(mocks.sendMessage).not.toHaveBeenCalled()
  })

  it('cotação alterada depois da proposta: envio pede confirmação (CA-028)', async () => {
    mocks.ensureConversation.mockResolvedValue(conversation(new Date(Date.now() + 3_600_000)))
    mocks.quoteFind.mockReturnValue([{ _id: QUOTE, status: 'aberta', itensAlteradosEm: new Date() }])
    await expect(sendProposal(companyCtx(['vendedor']), LEAD, PROPOSAL, { contactId: CONTACT })).rejects.toMatchObject({ status: 409, code: 'PROPOSAL_OUTDATED' })
    await sendProposal(companyCtx(['vendedor']), LEAD, PROPOSAL, { contactId: CONTACT, confirmarDesatualizada: true })
    expect(mocks.sendMessage).toHaveBeenCalledTimes(1)
  })

  it('rota: slug inexistente → 404; sem proposals.send → 403', async () => {
    const req = () => new NextRequest('http://x', { method: 'POST', body: JSON.stringify({ contactId: CONTACT }) })
    const params = { params: Promise.resolve({ slug: 'acme', id: LEAD, proposalId: PROPOSAL }) }
    mocks.requireCompany.mockRejectedValueOnce(new AuthorizationError(404))
    expect((await sendRoute(req(), params)).status).toBe(404)
    mocks.requireCompany.mockResolvedValueOnce(companyCtx(['diretoria']))
    expect((await sendRoute(req(), params)).status).toBe(403)
  })
})

describe('filial da venda diferente da filial do cliente (regressão da revisão do PR #31)', () => {
  beforeEach(() => mocks.offerFind.mockReturnValue([saleBranchOffer()]))

  it('gerar proposta: a oferta exclusiva da filial da venda vale; cotação antiga (sem filial da venda) usa a do cliente', async () => {
    mocks.quoteFindOne.mockReturnValue(saleBranchQuote(SALE_BRANCH))
    await expect(emitProposal(companyCtx(['vendedor']), LEAD, emitInput)).resolves.toMatchObject({ versao: 1 })
    mocks.quoteFindOne.mockReturnValue(saleBranchQuote(null))
    await expect(emitProposal(companyCtx(['vendedor']), LEAD, emitInput)).rejects.toMatchObject({ status: 422, code: 'OFFER_ENDED' })
  })

  it('enviar proposta: a cotação é lida com a filial da venda e a oferta dela não é dada como encerrada', async () => {
    mocks.proposalFindOne.mockReturnValue(proposal())
    mocks.ensureConversation.mockResolvedValue(conversation(new Date(Date.now() + 3_600_000)))
    mocks.quoteFindOne.mockReturnValue(saleBranchQuote(SALE_BRANCH))
    await sendProposal(companyCtx(['vendedor']), LEAD, PROPOSAL, { contactId: CONTACT })
    expect(mocks.sendMessage).toHaveBeenCalledTimes(1)

    mocks.sendMessage.mockClear()
    mocks.quoteFindOne.mockReturnValue(saleBranchQuote(null))
    await expect(sendProposal(companyCtx(['vendedor']), LEAD, PROPOSAL, { contactId: CONTACT })).rejects.toMatchObject({ status: 422, code: 'OFFER_ENDED' })
    expect(mocks.sendMessage).not.toHaveBeenCalled()
  })

  it('revalidação da proposta vencida busca as ofertas da filial da venda, com a UF dela', async () => {
    mocks.proposalFindOne.mockReturnValue({ numero: '000123', versao: 1, validaAte: new Date(Date.now() - DAY), canceladaEm: null })
    mocks.quoteFindOne.mockReturnValue(saleBranchQuote(SALE_BRANCH))
    mocks.pricing.mockReturnValue({ preco: 85, precoTabela: 100, oferta: { id: OFFER_ID, itemId: 'oi1', nome: 'Queima Londrina' } })
    await expect(emitProposal(companyCtx(['vendedor']), LEAD, emitInput)).resolves.toMatchObject({ versao: 2 })
    expect(mocks.bestOffers).toHaveBeenCalledWith(IDS.companyA, IDS.branch2, expect.anything(), 'PR')
    expect(mocks.quoteFindOneAndUpdate).not.toHaveBeenCalled()
  })

  it('prévia do assistente mostra a filial da venda da cotação escolhida (como o PDF)', async () => {
    mocks.quoteFindOne.mockReturnValue(saleBranchQuote(SALE_BRANCH))
    await expect(proposalPreviewContext(companyCtx(['vendedor']), LEAD, QUOTE)).resolves.toMatchObject({ filialNome: 'Londrina' })
    await expect(proposalPreviewContext(companyCtx(['vendedor']), LEAD)).resolves.toMatchObject({ filialNome: 'Maringá Centro' })
    mocks.quoteFindOne.mockReturnValue(saleBranchQuote(null))
    await expect(proposalPreviewContext(companyCtx(['vendedor']), LEAD, QUOTE)).resolves.toMatchObject({ filialNome: 'Maringá Centro' })
  })
})

describe('lista e resposta do cliente', () => {
  it('selos calculados: versão anterior substituída; atual desatualizada quando a cotação mudou depois', async () => {
    const proposalFind = vi.fn()
    const { Proposal } = await import('@/lib/db/models/Proposal')
    ;(Proposal as unknown as { find: unknown }).find = () => chain(proposalFind())
    proposalFind.mockReturnValue([proposal({ _id: 'v2', versao: 2 }), proposal({ _id: 'v1', versao: 1, substituidaEm: new Date() })])
    mocks.quoteFind.mockReturnValue([{ _id: QUOTE, status: 'aberta', itensAlteradosEm: new Date() }])
    const [v2, v1] = await listLeadProposals(companyCtx(['vendedor']), LEAD)
    expect(v2).toMatchObject({ versao: 2, atual: true, desatualizada: true, substituida: false, vencida: false })
    expect(v1).toMatchObject({ versao: 1, atual: false, substituida: true, desatualizada: false })
  })

  it('reprovar registra o motivo, mantém a cotação aberta e audita; trocar para aprovada não converte o lead (RN-022)', async () => {
    mocks.proposalFindOne.mockReturnValue(proposal())
    mocks.proposalFindOneAndUpdate.mockImplementation((_f: unknown, update: { $set: { resposta: unknown } }) => proposal({ resposta: update.$set.resposta }))
    const dto = await setProposalResult(companyCtx(['vendedor']), LEAD, PROPOSAL, { resultado: 'reprovada', motivo: 'Preço acima do esperado' })
    expect(mocks.proposalFindOneAndUpdate.mock.calls[0]![1].$set.resposta).toMatchObject({ situacao: 'reprovada', motivo: 'Preço acima do esperado', origem: 'manual' })
    expect(dto.resposta).toMatchObject({ situacao: 'reprovada', motivo: 'Preço acima do esperado', origem: 'manual' })
    expect(mocks.quoteFindOneAndUpdate).not.toHaveBeenCalled()
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'Proposta', acao: 'RESPONDER' }))

    mocks.proposalFindOne.mockReturnValue(proposal({ resposta: { situacao: 'reprovada', motivo: 'Preço' } }))
    const approved = await setProposalResult(companyCtx(['vendedor']), LEAD, PROPOSAL, { resultado: 'aprovada' })
    expect(approved.resposta).toMatchObject({ situacao: 'aprovada', motivo: null })
    expect(mocks.leadFindOne).not.toHaveBeenCalledWith(expect.objectContaining({ etapa: 'convertido' }))
  })

  it('Fechou a venda (issue #86): aprovar leva o cliente ao responsável da proposta; reprovar e desfazer não mexem no dono', async () => {
    const MARIA = 'd0000000000000000000000d'
    mocks.proposalFindOne.mockReturnValue(proposal({ responsavelId: MARIA }))
    mocks.proposalFindOneAndUpdate.mockImplementation((_f: unknown, update: { $set: { resposta: unknown } }) => proposal({ responsavelId: MARIA, resposta: update.$set.resposta }))
    await setProposalResult(companyCtx(['vendedor']), LEAD, PROPOSAL, { resultado: 'aprovada' })
    expect(mocks.claimSale).toHaveBeenCalledTimes(1)
    expect(mocks.claimSale).toHaveBeenCalledWith(expect.anything(), { clientId: 'c0000000000000000000000c', responsavelId: MARIA })

    mocks.claimSale.mockClear()
    await setProposalResult(companyCtx(['vendedor']), LEAD, PROPOSAL, { resultado: 'reprovada', motivo: 'Preço' })
    mocks.proposalFindOne.mockReturnValue(proposal({ responsavelId: MARIA, resposta: { situacao: 'aprovada' } }))
    await undoProposalResult(companyCtx(['vendedor']), LEAD, PROPOSAL)
    expect(mocks.claimSale).not.toHaveBeenCalled()
  })

  it('vencida também recebe resultado; desfazer volta para Aguardando cliente (RN-041, CA-077)', async () => {
    mocks.proposalFindOne.mockReturnValue(proposal({ validaAte: new Date(Date.now() - DAY) }))
    mocks.proposalFindOneAndUpdate.mockImplementation((_f: unknown, update: { $set: { resposta: unknown } }) => proposal({ validaAte: new Date(Date.now() - DAY), resposta: update.$set.resposta }))
    await expect(setProposalResult(companyCtx(['vendedor']), LEAD, PROPOSAL, { resultado: 'aprovada' })).resolves.toMatchObject({ resposta: { situacao: 'aprovada' }, vencida: true })
    mocks.proposalFindOne.mockReturnValue(proposal({ resposta: { situacao: 'aprovada' } }))
    await expect(undoProposalResult(companyCtx(['vendedor']), LEAD, PROPOSAL)).resolves.toMatchObject({ resposta: { situacao: 'sem_resposta', origem: null } })
  })

  it('versão substituída não recebe resultado (409)', async () => {
    mocks.proposalFindOne.mockReturnValue(proposal({ substituidaEm: new Date() }))
    await expect(setProposalResult(companyCtx(['vendedor']), LEAD, PROPOSAL, { resultado: 'aprovada' })).rejects.toMatchObject({ status: 409, code: 'PROPOSAL_NOT_RESPONDABLE' })
  })
})

describe('status da proposta pelos eventos do WhatsApp', () => {
  it('entregue/lida avançam o envio e a proposta (só para frente); falha não rebaixa', async () => {
    mocks.proposalFindOne.mockReturnValue({ _id: PROPOSAL, leadId: LEAD, filialId: IDS.branch1, status: 'enviada' })
    await applyProposalDeliveryStatus({ _id: MESSAGE as never, companyId: IDS.companyA as never, status: 'lida' })
    expect(mocks.proposalUpdateOne).toHaveBeenCalledWith(expect.objectContaining({ 'envios.messageId': MESSAGE }), { $set: { 'envios.$.status': 'lida' } })
    expect(mocks.proposalUpdateOne).toHaveBeenCalledWith(expect.objectContaining({ status: { $in: ['emitida', 'enviada', 'entregue'] } }), { $set: { status: 'lida' } })
    expect(mocks.publish).toHaveBeenCalledWith(expect.objectContaining({ event: 'lead-updated', payload: { leadId: LEAD } }))

    mocks.proposalUpdateOne.mockClear()
    await applyProposalDeliveryStatus({ _id: MESSAGE as never, companyId: IDS.companyA as never, status: 'falha' })
    expect(mocks.proposalUpdateOne).toHaveBeenCalledTimes(1)
  })

  it('confirmação de entrega atrasada não rebaixa uma proposta Lida (CA-029)', async () => {
    mocks.proposalFindOne.mockReturnValue({ _id: PROPOSAL, leadId: LEAD, filialId: IDS.branch1, status: 'lida' })
    await applyProposalDeliveryStatus({ _id: MESSAGE as never, companyId: IDS.companyA as never, status: 'entregue' })
    // Só avança a partir de situações abaixo de "entregue": a Lida não casa com o filtro.
    expect(mocks.proposalUpdateOne).toHaveBeenCalledWith(expect.objectContaining({ status: { $in: ['emitida', 'enviada'] } }), { $set: { status: 'entregue' } })
  })

  it('mensagem que não é de proposta não muda nada', async () => {
    mocks.proposalFindOne.mockReturnValue(null)
    await applyProposalDeliveryStatus({ _id: MESSAGE as never, companyId: IDS.companyA as never, status: 'entregue' })
    expect(mocks.proposalUpdateOne).not.toHaveBeenCalled()
  })
})
