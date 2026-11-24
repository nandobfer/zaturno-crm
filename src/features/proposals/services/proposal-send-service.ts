import { randomUUID } from "crypto"
import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Contact, type IContact } from "@/lib/db/models/Contact"
import { Conversation, type IConversation } from "@/lib/db/models/Conversation"
import type { IMessage } from "@/lib/db/models/Message"
import { Proposal, type IProposal, type IProposalSend } from "@/lib/db/models/Proposal"
import { recordAudit } from "@/lib/audit/record"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { loggerFor } from "@/lib/logger"
import { conversationMediaPrefix, safeFileName } from "@/lib/storage/keys"
import { getFileBuffer, uploadFile } from "@/lib/storage/s3"
import type { SendMessageInput } from "@/features/conversations/schemas"
import { optedOutContactIds } from "@/features/conversations/services/contact-opt-out"
import { ensureContactConversation, sendMessage } from "@/features/conversations/services/send-service"
import { findSendableTemplate } from "@/features/conversations/services/template-service"
import type { MessageDto } from "@/features/conversations/types"
import { Quote, type IQuote } from "@/lib/db/models/Quote"
import { assertOfferWindow } from "@/features/funnel/services/quote-offers"
import { assertQuoteWritable } from "@/features/funnel/services/quote-service"
import { inGender, PROPOSAL_STATUS_RANK, PROPOSAL_STATUSES, type ProposalSendStatus, type ProposalStatus } from "../constants"
import type { ProposalSendInput } from "../schemas"
import type { ProposalDto, ProposalRecipientDto } from "../types"
import { brDate } from "../utils/proposal-text"
import { sendBlockOf, type SendBlockCode } from "../utils/proposal-state"
import { categoryOfProposal } from "./proposal-dto"
import { documentNumberFor } from "@/features/sales-settings/services/document-sending-service"
import { findLeadForProposals, findScopedProposal, proposalDtoOf, proposalFileUnavailable, proposalStateOf, publishLeadProposals } from "./proposal-service"

/**
 * Envio da proposta pelo WhatsApp, sempre pela CONVERSA do contato (a mensagem aparece no
 * atendimento, com os mesmos guardas e permissões do compositor), no número de envio da regra de
 * Configurações › Vendas (ZC-37: conversa mais recente num número ativo, ou o número configurado). O PDF é copiado para a pasta
 * da conversa (o envio de mídia só aceita arquivos da conversa):
 *
 * - janela de 24 h aberta e sem template → documento com legenda;
 * - janela fechada (ou template escolhido) → template aprovado com cabeçalho de DOCUMENTO, com o PDF.
 *
 * O status da proposta acompanha os envios (enviada → entregue → lida), só para frente, pelos
 * status das mensagens no canal WhatsApp (`applyProposalDeliveryStatus`).
 */

export const MESSAGE_TO_PROPOSAL: Partial<Record<ProposalSendStatus, ProposalStatus>> = { enviada: "enviada", entregue: "entregue", lida: "lida" }

const onlyDigits = (value: string) => value.replace(/\D/g, "")

/** Status que podem avançar para `next` (o da proposta nunca volta). */
export const belowRank = (next: ProposalStatus) => PROPOSAL_STATUSES.filter((status) => PROPOSAL_STATUS_RANK[status] < PROPOSAL_STATUS_RANK[next])

/**
 * Contatos do cliente para o envio: bloqueio (sem WhatsApp, opt-out, sem número de envio), o número de WhatsApp
 * pelo qual o documento sai (regra de Configurações › Vendas, ZC-37) e a janela da conversa nesse número.
 */
export async function listProposalRecipients(ctx: CompanyContext, leadId: string): Promise<ProposalRecipientDto[]> {
    await dbConnect()
    const lead = await findLeadForProposals(ctx, leadId)
    if (!lead.clientId) return []
    return documentRecipients(ctx, lead.clientId)
}

/** Contatos de um cliente para propostas e cotações (mesma regra nos dois envios). */
export async function documentRecipients(ctx: CompanyContext, clientId: Types.ObjectId): Promise<ProposalRecipientDto[]> {
    const contacts = (await Contact.find({ companyId: ctx.companyId, clientId, arquivadoEm: null }).sort({ principal: -1, nome: 1 }).lean()) as IContact[]
    const optedOut = await optedOutContactIds(ctx.companyId, contacts)
    const now = Date.now()
    return Promise.all(
        contacts.map(async (contact): Promise<ProposalRecipientDto> => {
            const optOut = optedOut.has(String(contact._id))
            let numberId: string | null = null
            let numberProblem: string | null = null
            try {
                numberId = await documentNumberFor(ctx.companyId, contact._id)
            } catch (error) {
                numberProblem = error instanceof Error ? error.message : "Sem número de envio"
            }
            const conversation = numberId
                ? ((await Conversation.findOne({ companyId: ctx.companyId, contactId: contact._id, whatsappNumberId: new Types.ObjectId(numberId) }).select("janelaExpiraEm").lean()) as Pick<IConversation, "janelaExpiraEm"> | null)
                : null
            const janela = conversation?.janelaExpiraEm
            return {
                contactId: String(contact._id),
                nome: contact.nome,
                celular: contact.celular ?? "",
                principal: Boolean(contact.principal),
                bloqueio: !contact.whatsappValido || !contact.celular ? "Sem WhatsApp válido" : optOut ? "Em opt-out" : numberProblem,
                janelaExpiraEm: janela && new Date(janela).getTime() > now ? new Date(janela).toISOString() : null,
                whatsappNumberId: numberId,
            }
        }),
    )
}

export interface StoredPdf {
    key: string
    fileName: string
    size: number
}

/** Copia o PDF (imutável) para a pasta da conversa, de onde o canal WhatsApp o recebe. */
async function copyPdfToConversation(ctx: CompanyContext, pdf: StoredPdf, conversationId: string): Promise<string> {
    const key = `${conversationMediaPrefix(ctx.companyId, conversationId)}${randomUUID()}-${safeFileName(pdf.fileName)}`
    try {
        await uploadFile(key, await getFileBuffer(pdf.key), "application/pdf")
    } catch (error) {
        loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId }).error({ err: error, file: pdf.fileName }, "[proposals] Falha ao copiar o PDF para a conversa")
        throw proposalFileUnavailable()
    }
    return key
}

/**
 * Conversa sem responsável: quem envia a assume (no `sendMessage`); sem a permissão de assumir, o
 * envio é recusado antes de copiar o PDF (MSG-058).
 */
export function assertCanTakeConversation(ctx: CompanyContext, conversation: IConversation, contatoNome: string) {
    if (conversation.responsavelId || ctx.can("conversations.take")) return
    throw new DomainError(403, `A conversa com ${contatoNome} está sem responsável e você não tem permissão para assumi-la. Peça a quem atende para assumir.`, "TAKE_REQUIRED")
}

/**
 * Mensagem do documento: janela de 24 h aberta → documento com legenda; fechada (ou modelo
 * escolhido) → modelo de mensagem aprovado com DOCUMENTO no cabeçalho, com o PDF (MSG-011).
 */
export async function documentMessage(
    ctx: CompanyContext,
    pdf: StoredPdf,
    input: Pick<ProposalSendInput, "legenda" | "template">,
    conversation: IConversation,
    documento: string,
): Promise<{ tipo: IProposalSend["tipo"]; message: SendMessageInput }> {
    const windowOpen = Boolean(conversation.janelaExpiraEm && new Date(conversation.janelaExpiraEm).getTime() > Date.now())
    const file = { mimeType: "application/pdf", fileName: pdf.fileName, fileSize: pdf.size }
    if (input.template) {
        const template = await findSendableTemplate(ctx, input.template.templateId, conversation.whatsappNumberId ? String(conversation.whatsappNumberId) : null)
        if (template.header?.format !== "DOCUMENT") throw new DomainError(422, `Escolha um modelo de mensagem com documento no cabeçalho: o PDF ${documento} vai nele.`, "TEMPLATE_NEEDS_DOCUMENT")
        const storageKey = await copyPdfToConversation(ctx, pdf, String(conversation._id))
        return { tipo: "template", message: { tipo: "template", ...input.template, midiaCabecalho: { storageKey, ...file } } }
    }
    if (!windowOpen) {
        throw new DomainError(409, "A janela de 24 h deste contato está fechada. Para enviar, é preciso um modelo de mensagem aprovado com documento no cabeçalho. Crie um em Configurações › WhatsApp.", "WINDOW_CLOSED_TEMPLATE_REQUIRED")
    }
    const storageKey = await copyPdfToConversation(ctx, pdf, String(conversation._id))
    return { tipo: "documento", message: { tipo: "media", mediaType: "document", storageKey, ...file, ...(input.legenda ? { legenda: input.legenda } : {}) } }
}

export async function sendProposal(ctx: CompanyContext, leadId: string, proposalId: string, input: ProposalSendInput): Promise<{ proposal: ProposalDto; message: MessageDto }> {
    await dbConnect()
    const { lead, proposal } = await findScopedProposal(ctx, leadId, proposalId)
    assertQuoteWritable(lead)
    const { state, latestVersao } = await proposalStateOf(ctx, proposal)
    const block = sendBlockOf(state, Boolean(input.confirmarDesatualizada))
    if (block) throw sendBlockError(block, proposal, latestVersao)
    await assertProposalOfferWindow(ctx, proposal)
    const contact = (await Contact.findOne({ _id: input.contactId, companyId: ctx.companyId, clientId: proposal.clientId, arquivadoEm: null }).lean()) as IContact | null
    if (!contact) throw new DomainError(404, "Contato não encontrado")
    // Garante a conversa no número de envio (regra de Configurações › Vendas) — mesma regra do atendimento.
    const conversation = await ensureContactConversation(ctx, String(contact._id), await documentNumberFor(ctx.companyId, contact._id))
    assertCanTakeConversation(ctx, conversation, contact.nome)
    const { tipo, message } = await documentMessage(ctx, proposal.pdf, input, conversation, `d${categoryOfProposal(proposal).artigo} ${categoryOfProposal(proposal).titulo.toLowerCase()}`)
    const sent = await sendMessage(ctx, String(conversation._id), message)

    const status = sent.status as ProposalSendStatus
    const send: IProposalSend = {
        _id: new Types.ObjectId(),
        contactId: contact._id,
        contatoNome: contact.nome,
        telefone: contact.celular ?? "",
        conversationId: conversation._id,
        messageId: new Types.ObjectId(sent.id),
        tipo,
        status,
        em: new Date(),
        userId: new Types.ObjectId(ctx.auth.userId),
        userNome: ctx.auth.user.nome ?? null,
    }
    await Proposal.updateOne({ _id: proposal._id, companyId: ctx.companyId }, { $push: { envios: send } })
    const next = MESSAGE_TO_PROPOSAL[status]
    if (next) await Proposal.updateOne({ _id: proposal._id, companyId: ctx.companyId, status: { $in: belowRank(next) } }, { $set: { status: next } })

    await recordAudit({
        companyId: ctx.companyId,
        userId: ctx.auth.userId,
        authId: ctx.auth.authId,
        entidade: "Proposta",
        entidadeId: String(proposal._id),
        acao: "ENVIAR",
        depois: { numero: proposal.numero, versao: proposal.versao, contactId: String(contact._id), telefone: onlyDigits(contact.celular ?? ""), tipo, messageId: sent.id, status },
    })
    loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId }).info({ proposalId: String(proposal._id), tipo, status }, "[proposals] Proposta enviada pelo WhatsApp")
    await publishLeadProposals(ctx.companyId, lead)
    const updated = (await Proposal.findById(proposal._id).lean()) as IProposal
    return { proposal: await proposalDtoOf(ctx, updated), message: sent }
}

/**
 * A proposta só vale até o fim das ofertas da cotação (D3): oferta encerrada depois da geração ou
 * validade além do fim (oferta encurtada) bloqueiam o envio; a saída é atualizar o preço ou remover
 * o produto e gerar nova versão (com validade menor, se preciso).
 */
async function assertProposalOfferWindow(ctx: CompanyContext, proposal: IProposal) {
    // `filialVenda`: as ofertas são as da filial que precificou a cotação (a da proposta só em cotação antiga).
    const quote = (await Quote.findOne({ _id: proposal.quoteId, companyId: ctx.companyId }).select("itens status filialVenda").lean()) as Pick<IQuote, "itens" | "status" | "filialVenda"> | null
    if (!quote || quote.status !== "aberta") return
    const now = new Date()
    const dias = Math.max(0, Math.ceil((new Date(proposal.validaAte).getTime() - now.getTime()) / (24 * 60 * 60 * 1000)))
    await assertOfferWindow(ctx.companyId, proposal.filialId ? String(proposal.filialId) : null, quote, dias, "proposta", now)
}

/** Mensagem e saída de cada bloqueio de envio (MSG-012, MSG-013, MSG-015, MSG-037), no gênero da categoria. */
function sendBlockError(code: SendBlockCode, proposal: IProposal, latestVersao: number): DomainError {
    const { titulo, artigo } = categoryOfProposal(proposal)
    const ref = `${titulo} nº ${proposal.numero} v${proposal.versao}`
    const g = (feminine: string) => inGender(feminine, artigo)
    switch (code) {
        case "PROPOSAL_REPLACED":
            return new DomainError(409, `${ref} foi ${g("substituída")} pela v${latestVersao}. Envie a versão atual.`, code)
        case "PROPOSAL_CANCELLED":
            return new DomainError(409, `${ref} foi ${g("cancelada")} com a cotação e não pode mais ser ${g("enviada")}.`, code)
        case "PROPOSAL_REJECTED":
            return new DomainError(409, `${ref} foi ${g("reprovada")} pelo cliente. Gere uma nova versão para enviar.`, code)
        case "PROPOSAL_EXPIRED":
            return new DomainError(409, `${titulo} nº ${proposal.numero} venceu em ${brDate(proposal.validaAte)}. Gere uma nova versão para enviar.`, code)
        case "PROPOSAL_OUTDATED":
            return new DomainError(409, `${titulo} nº ${proposal.numero} não reflete a cotação atual. Enviar assim mesmo?`, code)
    }
}

/**
 * Evento `message.status` de uma mensagem de proposta: atualiza o envio e avança o status da
 * proposta (nunca volta; falha não rebaixa). Sem proposta para a mensagem, não faz nada.
 */
export async function applyProposalDeliveryStatus(message: Pick<IMessage, "_id" | "companyId" | "status">): Promise<void> {
    const status = message.status as ProposalSendStatus
    if (!["enviada", "entregue", "lida", "falha"].includes(status)) return
    const proposal = (await Proposal.findOne({ companyId: message.companyId, "envios.messageId": message._id }).select("_id leadId filialId status").lean()) as Pick<IProposal, "_id" | "leadId" | "filialId" | "status"> | null
    if (!proposal) return
    await Proposal.updateOne({ _id: proposal._id, "envios.messageId": message._id }, { $set: { "envios.$.status": status } })
    const next = MESSAGE_TO_PROPOSAL[status]
    if (next) await Proposal.updateOne({ _id: proposal._id, status: { $in: belowRank(next) } }, { $set: { status: next } })
    await publishLeadProposals(String(message.companyId), { _id: proposal.leadId, filialId: proposal.filialId })
}
