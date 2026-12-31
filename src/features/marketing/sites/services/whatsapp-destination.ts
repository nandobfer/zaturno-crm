import type { SendingNumber } from "@/features/whatsapp/numbers/directory"
import { findSendingNumber } from "@/features/whatsapp/numbers/directory"

/** Destino de um botão de WhatsApp (ZC-97), sempre pelo diretório de números da empresa. */
export type DestinationStatus = "disponivel" | "leads_desligados" | "indisponivel"

export interface WhatsAppDestination {
    id: string
    canal: "meta" | "web"
    titulo: string
    /** Mesma referência de canal gravada no roteamento da mensagem recebida. */
    ref: string
    telefone: string | null
    situacao: DestinationStatus
    motivo: string | null
}

const digits = (value: string | null | undefined) => {
    const only = value?.replace(/\D/g, "") ?? ""
    return only.length >= 8 && only.length <= 15 ? only : null
}

function issueOf(number: SendingNumber, telefone: string | null): Pick<WhatsAppDestination, "situacao" | "motivo"> {
    if (number.removido) return { situacao: "indisponivel", motivo: "O número foi removido. Escolha outro." }
    if (!number.ativo) return { situacao: "indisponivel", motivo: "O número está desativado em Configurações › WhatsApp." }
    if (number.canal === "web" && !number.conectada) return { situacao: "indisponivel", motivo: "A instância está desconectada. Conecte de novo em Configurações › WhatsApp." }
    if (!telefone) return { situacao: "indisponivel", motivo: "O número ainda não tem telefone conhecido para montar o link." }
    if (number.canal === "web" && number.instance.criaLeads === false) return { situacao: "leads_desligados", motivo: "Esta instância não cria leads: a origem não seria associada. Ligue a criação de leads na configuração dela." }
    return { situacao: "disponivel", motivo: null }
}

export function toDestination(number: SendingNumber): WhatsAppDestination {
    const telefone = digits(number.canal === "meta" ? number.number?.displayPhoneNumber : number.instance.numero)
    const ref = number.canal === "meta" ? (number.number?.phoneNumberId ?? "") : `web:${number.id}`
    return { id: number.id, canal: number.canal, titulo: number.titulo, ref, telefone, ...issueOf(number, telefone) }
}

export async function findDestination(companyId: string, numberId: string): Promise<WhatsAppDestination | null> {
    const number = await findSendingNumber(companyId, numberId, { includeRemoved: true })
    return number ? toDestination(number) : null
}

/** Destinos de vários botões, com uma consulta por número. */
export async function loadDestinationsOf(companyId: string, numberIds: readonly string[]): Promise<Map<string, WhatsAppDestination>> {
    const found = await Promise.all([...new Set(numberIds)].map((id) => findDestination(companyId, id)))
    return new Map(found.filter((item) => item !== null).map((item) => [item.id, item]))
}
