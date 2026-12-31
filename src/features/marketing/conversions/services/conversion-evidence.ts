import { Types, type ClientSession } from "mongoose"
import { inTransaction } from "@/lib/db/transaction"
import { Conversation, type IConversation } from "@/lib/db/models/Conversation"
import type { ILead } from "@/lib/db/models/Lead"
import { MarketingConsent } from "@/lib/db/models/MarketingConsent"
import { MarketingConversion, type IMarketingConversion } from "@/lib/db/models/MarketingConversion"
import { MarketingConversionEvidence, type IMarketingConversionEvidence } from "@/lib/db/models/MarketingConversionEvidence"
import { MarketingInteraction, type IMarketingInteraction } from "@/lib/db/models/MarketingInteraction"
import { MarketingMetaDispatch } from "@/lib/db/models/MarketingMetaDispatch"
import { Message, type IMessage } from "@/lib/db/models/Message"
import { User } from "@/lib/db/models/User"
import { DomainError, fieldDomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { recordAudit } from "@/lib/audit/record"
import { conversationScopeFilter, findScopedConversation } from "@/features/conversations/services/conversation-access"
import { findScopedLead } from "@/features/funnel/services/lead-access"
import { listSendingNumbers } from "@/features/whatsapp/numbers/directory"
import { assertMarketing } from "../../services/access"
import { publishLeadOrigin } from "../../services/events"
import { visibleInteractions } from "../../services/journey-query"
import { CONVERSION_PATHS, getRetentionPolicy } from "../../services/policy-service"
import { activeConditions, newExpiry, type RetentionPolicy } from "../../utils/expiration"
import { DECLARABLE_CHANNELS, type EvidenceChannel } from "../destinations/meta-web/constants"
import { META_EVENT_FACT } from "../destinations/meta-whatsapp/constants"
import { wakeMetaDeliveries } from "../destinations/meta-whatsapp/enqueue"
import type { EvidenceSaveInput } from "../destinations/meta-whatsapp/schemas"
import type { ConversionEvidenceDto } from "../destinations/meta-whatsapp/types"
import { provingMessage } from "../utils/proving-message"
import { loadLeadSignals } from "./conversion-eligibility"
import { findVisibleConversion, interactionLabel } from "./conversion-query"

/**
 * Comprovação do canal de uma conversão (ZC-100, D1): a pessoa aponta a mensagem recebida em que o cliente confirmou o
 * resultado e o anúncio que originou a conversa. Só as referências ficam guardadas; o horário do fato não muda. Exige
 * alcançar o lead e a conversa.
 */

const MAX_MESSAGES = 50
const TEXT_PREVIEW = 160
const WHATSAPP_FACTS: readonly string[] = Object.values(META_EVENT_FACT)

/** O envio de formulário aconteceu no site e o próprio envio comprova: ninguém informa o canal dele. */
function channelsFor(acontecimento: IMarketingConversion["acontecimento"]): EvidenceChannel[] {
    if (acontecimento === "submissao_site") return []
    return [...(WHATSAPP_FACTS.includes(acontecimento) ? (["whatsapp"] as const) : []), ...DECLARABLE_CHANNELS]
}

interface Opened {
    lead: ILead
    conversion: IMarketingConversion
    contactId: Types.ObjectId | null
    policy: RetentionPolicy
}

export async function openManagedConversion(ctx: CompanyContext, leadId: string, conversionId: string, now: Date): Promise<Opened> {
    assertMarketing(ctx, "marketing.manage_sends")
    await findScopedLead(ctx, leadId, "marketing.manage_sends")
    const { lead, conversion } = await findVisibleConversion(ctx, leadId, conversionId, now)
    const policy = await getRetentionPolicy()
    return { lead, conversion, policy, contactId: (await loadLeadSignals(lead, policy, now)).contactId }
}

/** Já enviado, enviando ou incerto: mudar a comprovação não teria efeito e confundiria o histórico. */
const isDispatched = async ({ companyId, _id }: IMarketingConversion) => Boolean(await MarketingMetaDispatch.exists({ companyId, conversionIds: _id, situacao: { $ne: "livre" } }))

const eligibleInteractions = ({ lead, conversion, contactId, policy }: Opened, conversationId: Types.ObjectId, now: Date) => ({
    companyId: conversion.companyId,
    leadId: { $in: [lead._id, ...(lead.leadsAbsorvidos ?? [])] },
    contactId,
    conversationId,
    ocorridaEm: { $lte: conversion.ocorridaEm },
    $and: visibleInteractions(policy, now),
})

const previewOf = (message: Pick<IMessage, "tipo" | "conteudo">) => {
    const text = message.conteudo?.texto?.trim() || message.conteudo?.midia?.caption?.trim()
    return text ? text.slice(0, TEXT_PREVIEW) : "Mensagem sem texto"
}

export async function getConversionEvidence(ctx: CompanyContext, leadId: string, conversionId: string, conversationId: string | undefined, now = new Date()): Promise<ConversionEvidenceDto> {
    const opened = await openManagedConversion(ctx, leadId, conversionId, now)
    const { conversion, contactId, policy } = opened
    const { companyId } = conversion
    const current = (await MarketingConversionEvidence.findOne({ companyId, conversionId: conversion._id, revisao: conversion.revisao, $and: activeConditions(policy, "retencaoEvidencias", CONVERSION_PATHS, now) }).lean()) as IMarketingConversionEvidence | null
    const author = current && Types.ObjectId.isValid(current.confirmadaPor) ? ((await User.findById(current.confirmadaPor).select("nome").lean()) as { nome?: string } | null) : null
    const atual = current && { canal: current.canal, confirmadaEm: current.confirmadaEm.toISOString(), confirmadaPorNome: author?.nome ?? null }
    const canais = channelsFor(conversion.acontecimento)
    const editavel = conversion.vigente && canais.length > 0 && !(await isDispatched(conversion))
    const empty = { editavel, canais, atual, conversas: [], mensagens: [], interacoes: [] }
    if (!editavel || !canais.includes("whatsapp") || !contactId || !ctx.can("conversations.view")) return empty

    const numbers = new Map((await listSendingNumbers(ctx.companyId, { canais: ["meta"] })).map((item) => [item.id, item.titulo]))
    const conversations = (await Conversation.find({ $and: [await conversationScopeFilter(ctx), { companyId, contactId }] }).sort({ ultimaInteracaoClienteEm: -1, _id: -1 }).lean()) as IConversation[]
    // WhatsApp Web não informa a origem do anúncio: a conversa nem é oferecida.
    const conversas = conversations
        .filter((item) => item.whatsappNumberId && numbers.has(String(item.whatsappNumberId)))
        .map((item) => ({ id: String(item._id), numero: numbers.get(String(item.whatsappNumberId))!, ultimaMensagemEm: item.ultimaInteracaoClienteEm?.toISOString() ?? null }))
    if (!conversationId) return { ...empty, conversas }
    if (!conversas.some((item) => item.id === conversationId)) throw new DomainError(404, "Conversa não encontrada")

    const chosen = new Types.ObjectId(conversationId)
    const interactions = (await MarketingInteraction.find({ ...eligibleInteractions(opened, chosen, now), classificacao: "anuncio_whatsapp" }).sort({ ocorridaEm: -1, _id: -1 }).lean()) as IMarketingInteraction[]
    const first = interactions.at(-1)
    const messages = first ? ((await Message.find(provingMessage(companyId, chosen, first.ocorridaEm, conversion.ocorridaEm)).sort({ enviadaEm: -1, _id: -1 }).limit(MAX_MESSAGES).lean()) as IMessage[]) : []
    return {
        editavel,
        canais,
        atual,
        conversas,
        mensagens: messages.map((item) => ({ id: String(item._id), texto: previewOf(item), enviadaEm: item.enviadaEm.toISOString() })),
        interacoes: interactions.map((item) => ({ id: String(item._id), label: interactionLabel(item), ocorridaEm: item.ocorridaEm.toISOString() })),
    }
}

type References = Pick<IMarketingConversionEvidence, "contactId" | "conversationId" | "messageId" | "interactionId">

async function resolveReferences(ctx: CompanyContext, opened: Opened, input: EvidenceSaveInput, now: Date): Promise<References> {
    if (input.canal !== "whatsapp") return { contactId: opened.contactId, conversationId: null, messageId: null, interactionId: null }
    const { companyId } = opened.conversion
    assertMarketing(ctx, "conversations.view")
    const conversation = await findScopedConversation(ctx, input.conversationId)
    if (!opened.contactId || String(conversation.contactId) !== String(opened.contactId)) throw fieldDomainError(422, "Esta conversa não é do contato da oportunidade.", "EVIDENCE_CONVERSATION", "conversationId")
    const interaction = (await MarketingInteraction.findOne({ ...eligibleInteractions(opened, conversation._id, now), _id: new Types.ObjectId(input.interactionId) }).lean()) as IMarketingInteraction | null
    if (!interaction) throw fieldDomainError(422, "Este anúncio não corresponde à oportunidade e à conversa.", "EVIDENCE_INTERACTION", "interactionId")
    const message = await Message.exists({ _id: new Types.ObjectId(input.messageId), ...provingMessage(companyId, conversation._id, interaction.ocorridaEm, opened.conversion.ocorridaEm) })
    if (!message) throw fieldDomainError(422, "Escolha uma mensagem recebida do cliente entre o anúncio e o resultado.", "EVIDENCE_MESSAGE", "messageId")
    return { contactId: opened.contactId, conversationId: conversation._id, messageId: message._id as Types.ObjectId, interactionId: interaction._id }
}

/** Relê e trava o que a comprovação guarda: uma revogação que terminou antes, ou que corre junto, vence. */
async function holdReferences(opened: Opened, { conversationId, messageId, interactionId }: References, now: Date, session?: ClientSession): Promise<void> {
    if (!conversationId || !messageId || !interactionId) return
    const { companyId, ocorridaEm } = opened.conversion
    const changed = () => new DomainError(409, "A autorização ou a origem mudou. Recarregue e tente de novo.", "EVIDENCE_CONFLICT")
    const interaction = (await MarketingInteraction.findOne({ ...eligibleInteractions(opened, conversationId, now), _id: interactionId }, null, { session }).lean()) as IMarketingInteraction | null
    if (!interaction) throw changed()
    const locked = await MarketingConsent.updateOne({ _id: interaction.consentId, companyId, estado: "autorizada", conflitoEm: null }, { $inc: { usos: 1 } }, { session })
    if (locked.matchedCount === 0) throw changed()
    if (!(await Message.exists({ _id: messageId, ...provingMessage(companyId, conversationId, interaction.ocorridaEm, ocorridaEm) }).session(session ?? null))) throw changed()
}

export async function saveConversionEvidence(ctx: CompanyContext, leadId: string, conversionId: string, input: EvidenceSaveInput, now = new Date()): Promise<ConversionEvidenceDto> {
    const opened = await openManagedConversion(ctx, leadId, conversionId, now)
    const { conversion, lead, policy } = opened
    const { companyId, _id, revisao } = conversion
    if (!conversion.vigente || !channelsFor(conversion.acontecimento).includes(input.canal)) throw new DomainError(422, "Este marco não aceita o canal informado.", "EVIDENCE_UNSUPPORTED")
    const references = await resolveReferences(ctx, opened, input, now)
    const expiry = newExpiry(policy, "retencaoEvidencias", conversion.ocorridaEm)
    await inTransaction(async (session) => {
        // Escrever na ocorrência põe a comprovação em disputa com a eliminação, a mescla e a reabertura.
        const held = await MarketingConversion.updateOne({ _id, companyId, revisao, vigente: true }, { $set: { comprovadaEm: now } }, { session })
        if (held.matchedCount === 0) throw new DomainError(409, "A conversão mudou. Recarregue e tente de novo.", "EVIDENCE_CONFLICT")
        if (await MarketingMetaDispatch.exists({ companyId, conversionIds: _id, situacao: { $ne: "livre" } }).session(session ?? null)) throw new DomainError(409, "Este resultado já foi enviado à Meta ou aguarda conferência.", "EVIDENCE_DISPATCHED")
        await holdReferences(opened, references, now, session)
        await MarketingConversionEvidence.updateOne(
            { companyId, conversionId: _id, revisao },
            { $set: { canal: input.canal, ...references, confirmadaPor: ctx.auth.userId, confirmadaEm: now, ocorridaEm: conversion.ocorridaEm, politicaVersao: expiry.versao, venceEm: expiry.venceEm } },
            { upsert: true, session },
        )
        await wakeMetaDeliveries(companyId, [_id], now, session)
    })
    await recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade: "MarketingConversao", entidadeId: String(_id), acao: "ATUALIZAR", depois: { operacao: "comprovacao", canal: input.canal, revisao } })
    await publishLeadOrigin(lead)
    return getConversionEvidence(ctx, leadId, conversionId, undefined, now)
}
