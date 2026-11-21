import { format } from "date-fns"
import { ptBR } from "date-fns/locale"
import { Types } from "mongoose"
import { Branch } from "@/lib/db/models/Branch"
import type { ICampaign } from "@/lib/db/models/Campaign"
import type { ICampaignRecipient } from "@/lib/db/models/CampaignRecipient"
import { Client } from "@/lib/db/models/Client"
import { Company } from "@/lib/db/models/Company"
import { Contact } from "@/lib/db/models/Contact"
import { Offer } from "@/lib/db/models/Offer"
import { userDisplayNames } from "@/features/users/services/user-display-names"
import type { FixedData, RecipientData } from "../utils/template-variables"

/** Dados das variáveis do template no servidor (mesmas origens da prévia da etapa WhatsApp). */

/** Número no formato da Meta (`to`): só dígitos, com DDI (55 quando vier sem). */
export function channelUserIdOf(celular: string): string {
    const digits = celular.replace(/\D/g, "")
    return digits.length === 10 || digits.length === 11 ? `55${digits}` : digits
}

export async function loadFixedData(companyId: string, campaign: Pick<ICampaign, "nome" | "offerId">): Promise<FixedData> {
    const [company, offer] = await Promise.all([
        Company.findById(companyId).select("nome").lean(),
        campaign.offerId ? Offer.findOne({ _id: campaign.offerId, companyId }).select("nome vigencia").lean() : null,
    ])
    return {
        campanha: { nome: campaign.nome },
        oferta: offer ? { nome: offer.nome, fimVigencia: offer.vigencia?.fim ? format(new Date(offer.vigencia.fim), "dd/MM/yyyy", { locale: ptBR }) : "" } : null,
        empresa: { nome: company?.nome ?? "" },
    }
}

export interface RecipientContext {
    recipient: ICampaignRecipient
    celular: string | null
    data: RecipientData
}

/** Destinatários com celular e dados do cliente, do contato e do responsável (um lote). */
export async function loadRecipientContexts(companyId: string, recipients: ICampaignRecipient[]): Promise<RecipientContext[]> {
    const ids = <T,>(values: T[]) => [...new Set(values.filter(Boolean).map(String))].map((id) => new Types.ObjectId(id))
    const [clients, contacts] = await Promise.all([
        Client.find({ companyId, _id: { $in: ids(recipients.map((r) => r.clientId)) } }).select("razaoSocial nomeFantasia cidade uf vendedorId filialId").lean(),
        Contact.find({ companyId, _id: { $in: ids(recipients.map((r) => r.contactId)) } }).select("nome celular").lean(),
    ])
    const clientById = new Map(clients.map((client) => [String(client._id), client]))
    const contactById = new Map(contacts.map((contact) => [String(contact._id), contact]))
    const [names, branches] = await Promise.all([
        userDisplayNames(clients.map((client) => client.vendedorId).filter((id): id is Types.ObjectId => Boolean(id))),
        Branch.find({ companyId, _id: { $in: ids(clients.map((client) => client.filialId)) } }).select("nome").lean(),
    ])
    const branchById = new Map(branches.map((branch) => [String(branch._id), branch.nome]))
    return recipients.map((recipient) => {
        const client = clientById.get(String(recipient.clientId))
        const contact = recipient.contactId ? contactById.get(String(recipient.contactId)) : undefined
        return {
            recipient,
            celular: contact?.celular ?? null,
            data: {
                cliente: { razaoSocial: client?.razaoSocial ?? "", nomeFantasia: client?.nomeFantasia ?? null, cidade: client?.cidade ?? "", uf: client?.uf ?? "" },
                contato: { nome: contact?.nome ?? "" },
                responsavel: {
                    vendedor: client?.vendedorId ? (names.get(String(client.vendedorId)) ?? null) : null,
                    filial: client?.filialId ? (branchById.get(String(client.filialId)) ?? null) : null,
                },
            },
        }
    })
}
