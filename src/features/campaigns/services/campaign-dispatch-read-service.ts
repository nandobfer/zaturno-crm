import { Types } from "mongoose"
import type { CompanyContext } from "@/lib/auth/context"
import { CampaignRecipient } from "@/lib/db/models/CampaignRecipient"
import { Client } from "@/lib/db/models/Client"
import { Contact } from "@/lib/db/models/Contact"
import { Conversation } from "@/lib/db/models/Conversation"
import { Message, type MessageContent, type MessageType } from "@/lib/db/models/Message"
import { messagePreviewText } from "@/features/conversations/utils/message-text"
import type { RecipientsQuery } from "../schemas"
import type { CampaignRecipientPageDto, CampaignRecipientRowDto } from "../types"
import { channelUserIdOf } from "./dispatch-data"
import { recipientView } from "../utils/dispatch"
import { findCampaign } from "./campaign-service"

/** Tabela de destinatários do disparo (motor do CRM): lida de `campaign_recipients`, sempre na empresa. */

const PAGE = 100

type Reply = NonNullable<CampaignRecipientRowDto["resposta"]>

/** Primeira resposta de cada contato atribuída à campanha (mensagem de entrada com `campanhaId`). */
export async function firstReplies(companyId: string, campaignId: Types.ObjectId | string, contactIds: Types.ObjectId[]): Promise<Map<string, Reply>> {
    if (!contactIds.length) return new Map()
    // Todas as conversas do contato (uma por número): a resposta atribuída à campanha chega na do número dela.
    const conversations = await Conversation.find({ companyId, contactId: { $in: contactIds } }).select("_id contactId").lean()
    if (!conversations.length) return new Map()
    const contactOf = new Map(conversations.map((item) => [String(item._id), String(item.contactId)]))
    const rows = (await Message.aggregate([
        { $match: { companyId: new Types.ObjectId(companyId), campanhaId: new Types.ObjectId(String(campaignId)), direcao: "entrada", conversationId: { $in: conversations.map((item) => item._id) } } },
        { $sort: { createdAt: 1 } },
        { $group: { _id: "$conversationId", tipo: { $first: "$tipo" }, conteudo: { $first: "$conteudo" }, em: { $first: "$createdAt" } } },
    ])) as Array<{ _id: Types.ObjectId; tipo: MessageType; conteudo: MessageContent | null; em: Date }>
    const replies = new Map<string, Reply>()
    for (const row of rows) {
        const contactId = contactOf.get(String(row._id))
        if (contactId) replies.set(contactId, { previa: messagePreviewText(row.tipo, row.conteudo) || "Mensagem", em: new Date(row.em).toISOString(), conversationId: String(row._id) })
    }
    return replies
}

function stateFilter(estados: RecipientsQuery["estados"], now: Date): Record<string, unknown> | null {
    if (!estados.length) return null
    const or: Record<string, unknown>[] = []
    for (const estado of estados) {
        if (estado === "pending") or.push({ status: "pendente", $or: [{ "envio.reservadoAte": null }, { "envio.reservadoAte": { $lte: now } }, { envio: null }] })
        if (estado === "sending") or.push({ status: "pendente", "envio.reservadoAte": { $gt: now } })
        if (estado === "sent") or.push({ status: { $in: ["enviado", "entregue", "lida"] } }, { status: "falha", providerMessageId: { $type: "string" } })
        if (estado === "failed") or.push({ status: "falha", providerMessageId: { $not: { $type: "string" } } })
        if (estado === "cancelled") or.push({ status: "cancelado" })
        if (estado === "excluded") or.push({ status: "excluido" })
    }
    return { $or: or }
}

export async function listCampaignRecipients(ctx: CompanyContext, id: string, query: RecipientsQuery, now = new Date()): Promise<CampaignRecipientPageDto> {
    const campaign = await findCampaign(ctx, id)
    const offset = query.cursor ? Number(query.cursor) : 0
    const filter = { companyId: new Types.ObjectId(ctx.companyId), campaignId: campaign._id, ...(stateFilter(query.estados, now) ?? {}) }
    const rows = await CampaignRecipient.find(filter).sort({ _id: 1 }).skip(offset).limit(PAGE + 1).lean()
    const page = rows.slice(0, PAGE)
    const contactIds = page.map((item) => item.contactId).filter((value): value is Types.ObjectId => Boolean(value))
    const [clients, contacts, replies] = await Promise.all([
        Client.find({ companyId: ctx.companyId, _id: { $in: page.map((item) => item.clientId) } }).select("razaoSocial nomeFantasia").lean(),
        Contact.find({ companyId: ctx.companyId, _id: { $in: contactIds } }).select("nome celular").lean(),
        firstReplies(ctx.companyId, campaign._id, contactIds),
    ])
    const clientName = new Map(clients.map((client) => [String(client._id), client.nomeFantasia || client.razaoSocial]))
    const contactById = new Map(contacts.map((contact) => [String(contact._id), contact]))
    const destinatarios: CampaignRecipientRowDto[] = page.map((row) => {
        const contact = row.contactId ? contactById.get(String(row.contactId)) : undefined
        const view = recipientView(row, now)
        const falha = row.falha as { motivo?: string } | null
        return {
            recipientId: String(row._id),
            cliente: clientName.get(String(row.clientId)) ?? null,
            contato: contact?.nome ?? null,
            numero: contact?.celular ? channelUserIdOf(contact.celular) : "",
            ...view,
            enviadoEm: row.enviadoEm ? new Date(row.enviadoEm).toISOString() : null,
            respondeuEm: row.respondeuEm ? new Date(row.respondeuEm).toISOString() : null,
            tentativas: row.envio?.tentativas ?? 0,
            conteudo: null,
            falha: falha?.motivo ?? null,
            resposta: row.contactId ? (replies.get(String(row.contactId)) ?? null) : null,
        }
    })
    return { destinatarios, proximo: rows.length > PAGE ? String(offset + PAGE) : null }
}
