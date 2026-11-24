import { createHash, randomUUID } from "crypto"
import { createElement, type ReactElement } from "react"
import { renderToBuffer, type DocumentProps } from "@react-pdf/renderer"
import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Branch } from "@/lib/db/models/Branch"
import { Client } from "@/lib/db/models/Client"
import { Contact, type IContact } from "@/lib/db/models/Contact"
import type { IConversation } from "@/lib/db/models/Conversation"
import type { IMessage } from "@/lib/db/models/Message"
import { Quote, type IQuote, type IQuoteSend } from "@/lib/db/models/Quote"
import { User } from "@/lib/db/models/User"
import { Lead, type ILead } from "@/lib/db/models/Lead"
import { recordAudit } from "@/lib/audit/record"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { loggerFor, logger } from "@/lib/logger"
import { publishCompanyEvent } from "@/lib/pusher/channels"
import { conversationMediaPrefix, quotePdfKey, safeFileName } from "@/lib/storage/keys"
import { getFileBuffer, getFileUrl, uploadFile } from "@/lib/storage/s3"
import { formatDocument } from "@/features/clients/utils/document"
import { ensureContactConversation, sendMessage } from "@/features/conversations/services/send-service"
import { documentNumberFor } from "@/features/sales-settings/services/document-sending-service"
import type { MessageDto } from "@/features/conversations/types"
import type { ProposalSendStatus } from "@/features/proposals/constants"
import { pdfBrandColor } from "@/features/proposals/pdf/render-proposal-pdf"
import type { QuoteSendInput } from "@/features/proposals/schemas"
import { assertCanTakeConversation, documentMessage } from "@/features/proposals/services/proposal-send-service"
import { ALL_UFS } from "@/features/products/pricing"
import { QuoteDocument, type QuoteDocumentProps } from "../pdf/QuoteDocument"
import type { QuoteDto } from "../types"
import type { OfferWindow } from "../utils/offer-window"
import { agentQuoteDays, quoteValidityLine } from "../utils/quote-validity"
import { quoteFileName, quoteLabel } from "../utils/quote-code"
import { findScopedLead } from "./lead-access"
import { assertOfferWindow, quoteOfferWindow } from "./quote-offers"
import { quoteConditionTexts } from "./quote-conditions"
import { assertQuoteWritable, clientFilial, quoteDtos, quoteSavings } from "./quote-service"

/**
 * Envio direto da cotação ao cliente (RN-045 a RN-051): PDF padrão da empresa gerado a cada envio
 * e guardado como foi enviado, pela conversa do contato (mesmas guardas e formas do envio da
 * proposta). A cotação só vale até o fim da oferta mais próxima (D3): oferta encerrada bloqueia, e
 * o prazo opcional (1 a 30 dias) nunca passa do fim dela (MSG-055). Enviar não muda o funil, a
 * situação da cotação nem o resultado das propostas (RN-050).
 */

const ORDER: Record<ProposalSendStatus, number> = { enviando: 0, falha: 0, enviada: 1, entregue: 2, lida: 3 }


async function load(ctx: CompanyContext, leadId: string, quoteId: string) {
    const lead = await findScopedLead(ctx, leadId, "quotes.view")
    if (!Types.ObjectId.isValid(quoteId)) throw new DomainError(404, "Cotação não encontrada")
    const quote = (await Quote.findOne({ _id: quoteId, companyId: ctx.companyId, leadId: lead._id }).lean()) as IQuote | null
    if (!quote) throw new DomainError(404, "Cotação não encontrada")
    return { lead, quote }
}

/** Só cotação aberta com itens é enviada (MSG-049). */
function assertSendable(quote: IQuote) {
    const codigo = quoteLabel({ codigo: quote.codigo, id: String(quote._id) })
    if (quote.status !== "aberta") throw new DomainError(409, `A cotação ${codigo} está ${quote.status} e não pode ser enviada.`, "QUOTE_NOT_SENDABLE")
    if (quote.itens.length === 0) throw new DomainError(409, `Inclua ao menos um item para enviar a cotação ${codigo}.`, "QUOTE_EMPTY")
}

export { quoteValidityLine }

async function logoOf(ctx: CompanyContext): Promise<QuoteDocumentProps["logo"]> {
    const key = ctx.company.logoKey
    if (!key || !/\.(png|jpe?g)$/i.test(key)) return null
    try {
        return { data: await getFileBuffer(key), format: /\.png$/i.test(key) ? "png" : "jpg" }
    } catch (error) {
        logger.warn({ err: error instanceof Error ? error.message : error, companyId: ctx.companyId }, "[quotes] Logo da empresa indisponível; PDF sem logo")
        return null
    }
}

interface RenderInput {
    lead: ILead
    quote: IQuote
    contatoNome: string
    prazoDias: number | null
    observacao: string
    window: OfferWindow
    now: Date
    /** Vendedor do rodapé (envio pelo agente: o da carteira, ou ninguém); ausente = quem envia. */
    vendedor?: QuoteDocumentProps["vendedor"]
}

async function renderQuotePdf(ctx: CompanyContext, input: RenderInput): Promise<{ buffer: Buffer; size: number; sha256: string; validaAte: Date | null }> {
    const client = await Client.findOne({ _id: input.quote.clientId, companyId: ctx.companyId }).select("razaoSocial documento filialId").lean()
    const [branch, user, logo, condicoes] = await Promise.all([
        // A filial que vende (gravada na cotação); cotação antiga sem ela: a filial do cliente.
        input.quote.filialVenda
            ? { nome: input.quote.filialVenda.nome }
            : client?.filialId
              ? Branch.findOne({ _id: client.filialId, companyId: ctx.companyId }).select("nome").lean()
              : null,
        input.vendedor ? null : User.findById(ctx.auth.userId).select("nome email telefone").lean(),
        logoOf(ctx),
        // Parcelado de cada item (#267): o da oferta na UF da venda ou o da tabela.
        quoteConditionTexts(ctx.companyId, input.quote.itens, input.quote.filialVenda?.uf ?? ALL_UFS, input.now),
    ])
    const validity = quoteValidityLine(input.prazoDias, input.now, input.window)
    const codigo = quoteLabel({ codigo: input.quote.codigo, id: String(input.quote._id) })
    const props: QuoteDocumentProps = {
        codigo,
        geradaEm: new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }).format(input.now),
        empresaNome: ctx.company.nome,
        filialNome: branch?.nome ?? "",
        precosUf: input.quote.filialVenda ? (input.quote.filialVenda.uf === ALL_UFS ? "Todas as UFs" : input.quote.filialVenda.uf) : null,
        clienteNome: client?.razaoSocial ?? "",
        clienteDocumento: client?.documento ? formatDocument(client.documento) : "",
        contatoNome: input.contatoNome,
        itens: input.quote.itens.map((item) => ({
            descricao: item.descricao,
            unidade: item.unidade ?? "un",
            quantidade: item.quantidade,
            precoTabela: item.precoTabela ?? null,
            precoUnitario: item.precoUnitario,
            subtotal: item.subtotal,
            ofertaNome: item.ofertaNome ?? null,
            condicoes: condicoes.get(String(item._id)) ?? null,
        })),
        total: input.quote.total,
        economia: quoteSavings(input.quote.itens),
        validade: validity.texto,
        observacao: input.observacao,
        vendedor: input.vendedor ?? { nome: user?.nome ?? ctx.auth.user.nome ?? "", telefone: user?.telefone ?? "", email: user?.email ?? ctx.auth.user.email ?? "" },
        brandColor: pdfBrandColor(ctx.company.cores?.primaria),
        logo,
    }
    const buffer = await renderToBuffer(createElement(QuoteDocument, props) as unknown as ReactElement<DocumentProps>)
    return { buffer, size: buffer.length, sha256: createHash("sha256").update(buffer).digest("hex"), validaAte: validity.validaAte }
}

const fileUnavailable = () => new DomainError(503, "Não foi possível gerar o documento agora. Tente de novo em instantes; se continuar, avise o administrador.", "QUOTE_FILE_UNAVAILABLE")

async function publish(ctx: CompanyContext, lead: Pick<ILead, "_id" | "filialId">) {
    await publishCompanyEvent({ companyId: ctx.companyId, filialId: lead.filialId ? String(lead.filialId) : null, event: "lead-updated", payload: { leadId: String(lead._id) } })
}

async function deliver(
    ctx: CompanyContext,
    lead: ILead,
    quote: IQuote,
    contact: IContact,
    conversation: IConversation,
    pdf: IQuoteSend["pdf"],
    input: Pick<QuoteSendInput, "legenda" | "template">,
    extra: Pick<IQuoteSend, "prazoDias" | "validaAte" | "observacao" | "total">,
): Promise<{ quote: QuoteDto; message: MessageDto }> {
    const { tipo, message } = await documentMessage(ctx, pdf, input, conversation, "da cotação")
    const sent = await sendMessage(ctx, String(conversation._id), message)
    const dto = await recordQuoteSend(ctx, lead, quote, contact, conversation, pdf, { tipo, messageId: sent.id, status: sent.status as ProposalSendStatus }, extra, { userId: new Types.ObjectId(ctx.auth.userId), userNome: ctx.auth.user.nome ?? null })
    return { quote: dto, message: sent }
}

/** Registra o envio na cotação (situação acompanha a mensagem), audita e avisa as telas do lead. */
async function recordQuoteSend(
    ctx: CompanyContext,
    lead: ILead,
    quote: IQuote,
    contact: IContact,
    conversation: IConversation,
    pdf: IQuoteSend["pdf"],
    sent: { tipo: IQuoteSend["tipo"]; messageId: string; status: ProposalSendStatus },
    extra: Pick<IQuoteSend, "prazoDias" | "validaAte" | "observacao" | "total">,
    autor: Pick<IQuoteSend, "userId" | "userNome">,
): Promise<QuoteDto> {
    const { tipo, status } = sent
    const send: IQuoteSend = {
        _id: new Types.ObjectId(),
        contactId: contact._id,
        contatoNome: contact.nome,
        telefone: contact.celular ?? "",
        conversationId: conversation._id,
        messageId: new Types.ObjectId(sent.messageId),
        tipo,
        status,
        em: new Date(),
        ...autor,
        pdf,
        ...extra,
    }
    await Quote.updateOne({ _id: quote._id, companyId: ctx.companyId }, { $push: { envios: send } })
    await recordAudit({
        companyId: ctx.companyId,
        userId: ctx.auth.userId,
        authId: ctx.auth.authId,
        entidade: "Cotacao",
        entidadeId: String(quote._id),
        acao: "ENVIAR",
        depois: { codigo: quote.codigo ?? null, contactId: String(contact._id), tipo, status, messageId: sent.messageId, prazoDias: extra.prazoDias, total: extra.total, arquivo: pdf.fileName, ...(autor.userId ? {} : { autor: autor.userNome, origem: "agente" }) },
    })
    loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId }).info({ quoteId: String(quote._id), tipo, status }, "[quotes] Cotação enviada pelo WhatsApp")
    await publish(ctx, lead)
    const updated = (await Quote.findById(quote._id).lean()) as IQuote
    const filialId = await clientFilial(ctx.companyId, lead.clientId)
    return (await quoteDtos(ctx.companyId, filialId, [updated]))[0]!
}

export interface AgentQuoteSendInput {
    /** Conversa do atendimento do agente (o contato dela recebe o PDF). */
    conversation: IConversation
    /** Validade configurada na aba do agente; passa do fim das ofertas = o fim delas. */
    prazoDias: number | null
    /** Vendedor do rodapé do PDF (o da carteira); `null` = só a empresa. */
    vendedor: QuoteDocumentProps["vendedor"] | null
    /** "Agente Vendedor ({nome})": autor do envio no histórico da cotação. */
    autorNome: string
    /** Envio do documento pela conversa, com autoria do agente (sem assumir a conversa). */
    deliver: (file: { storageKey: string; fileName: string; size: number }) => Promise<{ messageId: string; status: ProposalSendStatus }>
}

/**
 * Envio da cotação pelo Agente Vendedor ("Pedido de cotação" desligado): mesmo PDF, guarda e
 * histórico do envio manual, pela conversa do atendimento e só com a janela de 24 h aberta (o agente
 * não usa modelo de mensagem). A conversa continua sem responsável; o envio fica sem usuário.
 */
export async function sendQuoteFromAgent(ctx: CompanyContext, leadId: string, quoteId: string, input: AgentQuoteSendInput): Promise<QuoteDto> {
    await dbConnect()
    const { lead, quote } = await load(ctx, leadId, quoteId)
    assertQuoteWritable(lead)
    assertSendable(quote)
    const { conversation } = input
    const windowOpen = Boolean(conversation.janelaExpiraEm && new Date(conversation.janelaExpiraEm).getTime() > Date.now())
    if (!windowOpen) throw new DomainError(409, "A janela de 24 h deste contato está fechada.", "WINDOW_CLOSED_TEMPLATE_REQUIRED")
    const contact = (await Contact.findOne({ _id: conversation.contactId, companyId: ctx.companyId, clientId: quote.clientId, arquivadoEm: null }).lean()) as IContact | null
    if (!contact) throw new DomainError(404, "Contato não encontrado")
    const filialId = await clientFilial(ctx.companyId, lead.clientId)
    const now = new Date()
    const current = await quoteOfferWindow(ctx.companyId, filialId, quote, now)
    const prazoDias = agentQuoteDays(current, input.prazoDias, now)
    const window = await assertOfferWindow(ctx.companyId, filialId, quote, prazoDias, "cotação", now)
    const vendedor = input.vendedor ?? { nome: "", telefone: "", email: "" }
    const pdf = await renderQuotePdf(ctx, { lead, quote, contatoNome: contact.nome, prazoDias, observacao: "", window, now, vendedor })
    const codigo = quoteLabel({ codigo: quote.codigo, id: String(quote._id) })
    const fileName = quoteFileName(codigo)
    const key = quotePdfKey(ctx.companyId, String(quote._id), `${now.getTime()}-${fileName}`)
    const storageKey = `${conversationMediaPrefix(ctx.companyId, String(conversation._id))}${randomUUID()}-${safeFileName(fileName)}`
    try {
        await uploadFile(key, pdf.buffer, "application/pdf")
        await uploadFile(storageKey, pdf.buffer, "application/pdf")
    } catch (error) {
        loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId }).error({ err: error, quoteId }, "[quotes] Falha ao guardar o PDF da cotação do agente")
        throw fileUnavailable()
    }
    const sent = await input.deliver({ storageKey, fileName, size: pdf.size })
    return recordQuoteSend(ctx, lead, quote, contact, conversation, { key, fileName, size: pdf.size, sha256: pdf.sha256 }, { tipo: "documento", ...sent }, { prazoDias, validaAte: pdf.validaAte, observacao: "", total: quote.total }, { userId: null, userNome: input.autorNome })
}

/**
 * Contato e conversa do envio, antes de gerar o PDF: escopo, WhatsApp válido, opt-out, conversa de
 * outra pessoa e, sem responsável, a permissão de assumir (MSG-058).
 */
async function recipient(ctx: CompanyContext, quote: IQuote, contactId: string): Promise<{ contact: IContact; conversation: IConversation }> {
    const contact = (await Contact.findOne({ _id: contactId, companyId: ctx.companyId, clientId: quote.clientId, arquivadoEm: null }).lean()) as IContact | null
    if (!contact) throw new DomainError(404, "Contato não encontrado")
    // Número de envio pela regra de Configurações › Vendas (ZC-37): conversa mais recente num número ativo ou o configurado.
    const conversation = await ensureContactConversation(ctx, String(contact._id), await documentNumberFor(ctx.companyId, contact._id))
    assertCanTakeConversation(ctx, conversation, contact.nome)
    return { contact, conversation }
}

/** "Enviar cotação": novo PDF com os valores atuais, guardado com o envio. */
export async function sendQuote(ctx: CompanyContext, leadId: string, quoteId: string, input: QuoteSendInput): Promise<{ quote: QuoteDto; message: MessageDto }> {
    await dbConnect()
    const { lead, quote } = await load(ctx, leadId, quoteId)
    assertQuoteWritable(lead)
    assertSendable(quote)
    const filialId = await clientFilial(ctx.companyId, lead.clientId)
    const now = new Date()
    const window = await assertOfferWindow(ctx.companyId, filialId, quote, input.prazoDias ?? null, "cotação", now)
    const { contact, conversation } = await recipient(ctx, quote, input.contactId)
    const pdf = await renderQuotePdf(ctx, { lead, quote, contatoNome: contact.nome, prazoDias: input.prazoDias ?? null, observacao: input.observacao ?? "", window, now })
    const codigo = quoteLabel({ codigo: quote.codigo, id: String(quote._id) })
    const fileName = quoteFileName(codigo)
    const key = quotePdfKey(ctx.companyId, String(quote._id), `${now.getTime()}-${fileName}`)
    try {
        await uploadFile(key, pdf.buffer, "application/pdf")
    } catch (error) {
        loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId }).error({ err: error, quoteId }, "[quotes] Falha ao guardar o PDF da cotação")
        throw fileUnavailable()
    }
    return deliver(ctx, lead, quote, contact, conversation, { key, fileName, size: pdf.size, sha256: pdf.sha256 }, input, {
        prazoDias: input.prazoDias ?? null,
        validaAte: pdf.validaAte,
        observacao: input.observacao ?? "",
        total: quote.total,
    })
}

/** "Reenviar" um envio com falha: o MESMO PDF ao mesmo contato, num novo envio (MSG-051). */
export async function resendQuote(ctx: CompanyContext, leadId: string, quoteId: string, sendId: string, input: Pick<QuoteSendInput, "legenda" | "template">): Promise<{ quote: QuoteDto; message: MessageDto }> {
    await dbConnect()
    const { lead, quote } = await load(ctx, leadId, quoteId)
    assertQuoteWritable(lead)
    assertSendable(quote)
    const previous = (quote.envios ?? []).find((send) => String(send._id) === sendId)
    if (!previous) throw new DomainError(404, "Envio não encontrado")
    const { contact, conversation } = await recipient(ctx, quote, String(previous.contactId))
    return deliver(ctx, lead, quote, contact, conversation, previous.pdf, input, { prazoDias: previous.prazoDias, validaAte: previous.validaAte, observacao: previous.observacao, total: previous.total })
}

/**
 * PDF de um envio (como foi enviado) ou o documento ATUAL ("Baixar PDF", sem registrar envio).
 * Abrir o de um envio exige ver cotações; baixar o atual exige enviar cotação.
 */
export async function quoteSendPdfUrl(ctx: CompanyContext, leadId: string, quoteId: string, sendId: string, download: boolean): Promise<string> {
    await dbConnect()
    const { quote } = await load(ctx, leadId, quoteId)
    const send = (quote.envios ?? []).find((row) => String(row._id) === sendId)
    if (!send) throw new DomainError(404, "Envio não encontrado")
    try {
        return await getFileUrl(send.pdf.key, download ? { downloadName: send.pdf.fileName } : {})
    } catch (error) {
        loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId }).error({ err: error, quoteId }, "[quotes] Falha ao abrir o PDF do envio")
        throw fileUnavailable()
    }
}

export async function currentQuotePdf(ctx: CompanyContext, leadId: string, quoteId: string): Promise<{ buffer: Buffer; fileName: string }> {
    await dbConnect()
    const { lead, quote } = await load(ctx, leadId, quoteId)
    if (quote.itens.length === 0) throw new DomainError(409, `Inclua ao menos um item para gerar o PDF da cotação ${quoteLabel({ codigo: quote.codigo, id: String(quote._id) })}.`, "QUOTE_EMPTY")
    const filialId = await clientFilial(ctx.companyId, lead.clientId)
    const now = new Date()
    const window = quote.status === "aberta" ? await quoteOfferWindow(ctx.companyId, filialId, quote, now) : { encerradas: [], proxima: null }
    const main = (await Contact.findOne({ companyId: ctx.companyId, clientId: quote.clientId, arquivadoEm: null }).sort({ principal: -1, createdAt: 1 }).select("nome").lean()) as Pick<IContact, "nome"> | null
    try {
        const pdf = await renderQuotePdf(ctx, { lead, quote, contatoNome: main?.nome ?? "", prazoDias: null, observacao: "", window, now })
        return { buffer: pdf.buffer, fileName: quoteFileName(quoteLabel({ codigo: quote.codigo, id: String(quote._id) })) }
    } catch (error) {
        loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId }).error({ err: error, quoteId }, "[quotes] Falha ao gerar o PDF da cotação")
        throw fileUnavailable()
    }
}

/**
 * Evento `message.status` de uma mensagem de envio de cotação: atualiza a situação do envio (só
 * avança; falha não rebaixa um envio já entregue). Sem cotação para a mensagem, não faz nada.
 */
export async function applyQuoteDeliveryStatus(message: Pick<IMessage, "_id" | "companyId" | "status">): Promise<void> {
    const status = message.status as ProposalSendStatus
    if (!["enviada", "entregue", "lida", "falha"].includes(status)) return
    const quote = (await Quote.findOne({ companyId: message.companyId, "envios.messageId": message._id }).select("_id leadId envios").lean()) as Pick<IQuote, "_id" | "leadId" | "envios"> | null
    if (!quote) return
    const current = (quote.envios ?? []).find((send) => String(send.messageId) === String(message._id))
    if (!current) return
    const advances = status === "falha" ? ORDER[current.status] === 0 : ORDER[status] > ORDER[current.status]
    if (!advances) return
    await Quote.updateOne({ _id: quote._id, "envios.messageId": message._id }, { $set: { "envios.$.status": status } })
    const lead = (await Lead.findById(quote.leadId).select("_id filialId").lean()) as Pick<ILead, "_id" | "filialId"> | null
    if (lead) await publishCompanyEvent({ companyId: String(message.companyId), filialId: lead.filialId ? String(lead.filialId) : null, event: "lead-updated", payload: { leadId: String(lead._id) } })
}
