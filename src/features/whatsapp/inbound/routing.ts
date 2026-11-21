import { Types } from "mongoose"
import { Contact, type IContact } from "@/lib/db/models/Contact"
import { Conversation, type IConversation } from "@/lib/db/models/Conversation"

/**
 * Para onde vai a mensagem recebida DENTRO de uma empresa (cópia do `routeInbound` do CRM antigo,
 * restrito à empresa que cadastrou o número que recebeu):
 *   1. a conversa com envio mais recente para o celular;
 *   2. senão, a conversa com atividade mais recente;
 *   3. senão, o contato conhecido mais recente (cria a conversa);
 *   4. senão (celular desconhecido): contato NÃO IDENTIFICADO + conversa, na filial de entrada da
 *      empresa (se houver), sem responsável. Upsert evita duplicar com mensagens simultâneas.
 */

export type RoutingReason = "ultimo_outbound" | "ultima_atividade" | "contato_conhecido" | "numero_da_empresa"

export interface RoutingResult {
    contact: IContact
    conversation: IConversation
    roteamento: { motivo: RoutingReason; phoneNumberId: string }
    novoContato: boolean
}

const time = (value: Date | null | undefined) => (value ? new Date(value).getTime() : 0)

/** Dois upserts simultâneos podem colidir no índice único: a segunda tentativa encontra o registro. */
export async function upsertWithRetry<T>(run: () => Promise<T>): Promise<T> {
    try {
        return await run()
    } catch (error) {
        if ((error as { code?: number }).code === 11000) return run()
        throw error
    }
}

async function ensureConversation(contact: IContact): Promise<IConversation> {
    return upsertWithRetry(
        async () =>
            (await Conversation.findOneAndUpdate(
                { companyId: contact.companyId, contactId: contact._id },
                { $setOnInsert: { clientId: contact.clientId ?? null, filialId: contact.filialId ?? null, createdAt: new Date() } },
                { upsert: true, returnDocument: "after" },
            ).lean()) as IConversation,
    )
}

async function createUnidentified(companyId: Types.ObjectId, filialEntradaId: Types.ObjectId | null, celular: string, displayName: string | null): Promise<IContact> {
    return upsertWithRetry(
        async () =>
            (await Contact.findOneAndUpdate(
                { companyId, celular, clientId: null },
                {
                    $setOnInsert: {
                        nome: displayName?.trim().slice(0, 120) || `+${celular}`,
                        cargo: "",
                        origem: "inbound_desconhecido",
                        whatsappValido: true,
                        principal: false,
                        filialId: filialEntradaId,
                        createdAt: new Date(),
                        createdBy: "system",
                    },
                },
                { upsert: true, returnDocument: "after" },
            ).lean()) as IContact,
    )
}

export async function routeInboundInCompany(input: {
    companyId: Types.ObjectId
    filialEntradaId: Types.ObjectId | null
    celular: string
    displayName: string | null
    phoneNumberId: string
}): Promise<RoutingResult> {
    const contacts = (await Contact.find({ companyId: input.companyId, celular: input.celular }).lean()) as IContact[]
    if (contacts.length > 0) {
        const conversations = (await Conversation.find({ companyId: input.companyId, contactId: { $in: contacts.map((contact) => contact._id) } }).lean()) as IConversation[]
        const byOutbound = [...conversations].filter((c) => c.ultimoOutboundEm).sort((a, b) => time(b.ultimoOutboundEm) - time(a.ultimoOutboundEm))[0]
        const byActivity = [...conversations].filter((c) => c.ultimaMensagemEm).sort((a, b) => time(b.ultimaMensagemEm) - time(a.ultimaMensagemEm))[0]
        const chosen = byOutbound ?? byActivity
        if (chosen) {
            const contact = contacts.find((item) => String(item._id) === String(chosen.contactId))!
            return { contact, conversation: chosen, roteamento: { motivo: byOutbound ? "ultimo_outbound" : "ultima_atividade", phoneNumberId: input.phoneNumberId }, novoContato: false }
        }
        const recent = [...contacts].sort((a, b) => time((b as { updatedAt?: Date }).updatedAt) - time((a as { updatedAt?: Date }).updatedAt))[0]!
        return { contact: recent, conversation: await ensureConversation(recent), roteamento: { motivo: "contato_conhecido", phoneNumberId: input.phoneNumberId }, novoContato: false }
    }
    const contact = await createUnidentified(input.companyId, input.filialEntradaId, input.celular, input.displayName)
    return { contact, conversation: await ensureConversation(contact), roteamento: { motivo: "numero_da_empresa", phoneNumberId: input.phoneNumberId }, novoContato: true }
}
