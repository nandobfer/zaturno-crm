import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Branch } from "@/lib/db/models/Branch"
import { Contact, type IContact } from "@/lib/db/models/Contact"
import { Conversation, type IConversation } from "@/lib/db/models/Conversation"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { findScopedClient } from "@/features/clients/services/client-access"
import { userDisplayNames } from "@/features/users/services/user-display-names"
import type { StartContactDto, StartContactListDto } from "../types"
import { evaluateStartContact } from "../utils/start-conversation-rules"
import { conversationMetricsScopeFilter } from "./conversation-access"
import { resolveSendingNumber } from "@/features/whatsapp/numbers/directory"

/**
 * Contatos do cliente para iniciar conversa: empresa → escopo do cliente (404) e,
 * por contato, WhatsApp, opt-out e a conversa existente NO NÚMERO escolhido (uma conversa por contato e
 * número, ZC-37; sem número informado, o único ativo da empresa). A conversa é buscada SEM escopo para
 * saber se outra pessoa atende; o id e o nome do responsável só saem quando quem pergunta vê a
 * conversa (escopo filial/carteira; Bolsão só com `conversations.bolsao`).
 */
export async function listStartContacts(ctx: CompanyContext, clientId: string, numberId?: string | null): Promise<StartContactListDto> {
    if (!ctx.can("conversations.send_template") || !ctx.can("clients.view")) throw new DomainError(403, "Você não tem permissão para iniciar conversas")
    await dbConnect()
    const client = await findScopedClient(ctx, clientId)
    // ZC-47: o número pode ser uma instância de WhatsApp Web (sem janela nem template).
    const resolution = await resolveSendingNumber(ctx.companyId, numberId)
    const whatsappNumberId = resolution.ok ? new Types.ObjectId(resolution.number.id) : null
    const canal = resolution.ok ? resolution.number.canal : "meta"
    const contacts = (await Contact.find({ companyId: ctx.companyId, clientId: client._id, arquivadoEm: null }).sort({ principal: -1, nome: 1 }).lean()) as IContact[]
    const ids = contacts.map((contact) => contact._id)
    const conversations = ids.length && whatsappNumberId ? ((await Conversation.find({ companyId: ctx.companyId, contactId: { $in: ids }, whatsappNumberId }).lean()) as IConversation[]) : []
    const visible = conversations.length
        ? new Set(
              ((await Conversation.find({ ...(await conversationMetricsScopeFilter(ctx)), _id: { $in: conversations.map((item) => item._id) } }).select("_id").lean()) as Array<{ _id: Types.ObjectId }>).map((item) =>
                  String(item._id),
              ),
          )
        : new Set<string>()
    const podeBolsao = ctx.can("conversations.bolsao")
    const isVisible = (conversation: IConversation) => visible.has(String(conversation._id)) && (!conversation.bolsaoDesde || podeBolsao)
    const others = conversations.filter((item) => item.responsavelId && String(item.responsavelId) !== ctx.auth.userId && isVisible(item)).map((item) => item.responsavelId!)
    const people = [...others, ...(client.vendedorId ? [client.vendedorId] : [])]
    const names = people.length ? await userDisplayNames(people) : new Map<string, string>()
    const branch = client.filialId ? ((await Branch.findOne({ _id: client.filialId, companyId: ctx.companyId }).select("nome").lean()) as { nome: string } | null) : null
    const byContact = new Map(conversations.map((item) => [String(item.contactId), item]))
    const clientOptOut = Boolean(client.optOut)

    const contatos = contacts.map((contact): StartContactDto => {
        const conversation = byContact.get(String(contact._id))
        const shown = conversation ? isVisible(conversation) : false
        const responsavelId = conversation?.responsavelId ? String(conversation.responsavelId) : null
        const conversa: StartContactDto["conversa"] = conversation
            ? {
                  id: shown ? String(conversation._id) : null,
                  responsavel: responsavelId ? (responsavelId === ctx.auth.userId ? "eu" : "outro") : null,
                  responsavelNome: shown && responsavelId ? (names.get(responsavelId) ?? null) : null,
                  bolsao: Boolean(conversation.bolsaoDesde),
                  janelaExpiraEm: conversation.janelaExpiraEm ? new Date(conversation.janelaExpiraEm).toISOString() : null,
              }
            : null
        const optOut = clientOptOut || Boolean(contact.optOutEm)
        const rule = evaluateStartContact({ celular: contact.celular ?? null, whatsappValido: contact.whatsappValido === true, optOut, conversa, podeBolsao, canal })
        return {
            id: String(contact._id),
            nome: contact.nome,
            cargo: contact.cargo ?? "",
            celular: contact.celular ?? null,
            whatsappValido: contact.whatsappValido === true,
            telefone: contact.telefone ?? null,
            optOut,
            conversa,
            ...rule,
        }
    })
    return {
        clientId: String(client._id),
        clientOptOut,
        cliente: {
            razaoSocial: client.razaoSocial,
            nomeFantasia: client.nomeFantasia ?? null,
            cidade: client.cidade ?? "",
            uf: client.uf ?? "",
            vendedor: client.vendedorId ? (names.get(String(client.vendedorId)) ?? null) : null,
            filial: branch?.nome ?? null,
        },
        contatos,
    }
}
