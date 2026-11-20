import type { RecipientStatus } from "@/lib/db/models/CampaignRecipient"

/**
 * Contato do cliente na campanha (relatório "Por campanha" e tela de clientes da campanha).
 * - Contatado: a Meta entregou a mensagem (`entregue` ou `lida`) em ao menos um contato do cliente.
 * - Não contatado: o motivo é a situação ATUAL do envio mais promissor do cliente.
 * Os códigos de erro são da plataforma (Meta), iguais para todas as empresas; o prazo de "não
 * entregue" é configurado por empresa (aba Dashboards).
 */

export const NOT_CONTACTED_REASONS = ["fila", "sem_whatsapp", "limite_meta", "opt_out_marketing", "nao_entregue", "aguardando_entrega", "outros"] as const
export type NotContactedReason = (typeof NOT_CONTACTED_REASONS)[number]

export const NOT_CONTACTED_REASON_LABEL: Record<NotContactedReason, string> = {
    fila: "Aguardando envio (na fila)",
    sem_whatsapp: "Sem WhatsApp",
    limite_meta: "Limite ou bloqueio da Meta",
    opt_out_marketing: "Optou por não receber marketing",
    nao_entregue: "Enviado, não entregue",
    aguardando_entrega: "Enviado, aguardando entrega",
    outros: "Outros motivos",
}

/** Códigos de erro da Meta (Cloud API) → motivo. Código ausente ou desconhecido = "Outros motivos". */
export const META_ERROR_REASON: Readonly<Record<number, NotContactedReason>> = {
    131026: "sem_whatsapp",
    131049: "limite_meta",
    131048: "limite_meta",
    131056: "limite_meta",
    130429: "limite_meta",
    131050: "opt_out_marketing",
}

export function reasonSource(reason: NotContactedReason, prazoHoras: number): string {
    switch (reason) {
        case "fila":
            return "CRM"
        case "nao_entregue":
            return `Meta · enviado há mais de ${prazoHoras} h sem entrega`
        case "aguardando_entrega":
            return `Meta · enviado há menos de ${prazoHoras} h`
        case "outros":
            return "Falhas sem código ou com outro código"
        default: {
            const codes = Object.entries(META_ERROR_REASON)
                .filter(([, value]) => value === reason)
                .map(([code]) => code)
            return `Meta · erro ${codes.join(", ")}`
        }
    }
}

/** Do motivo mais "vivo" (ainda pode virar contato) ao definitivo: decide o motivo do cliente. */
const REASON_PRIORITY: readonly NotContactedReason[] = ["aguardando_entrega", "fila", "nao_entregue", "limite_meta", "opt_out_marketing", "sem_whatsapp", "outros"]

export interface RecipientContactInput {
    status: RecipientStatus
    enviadoEm: Date | null
    falha?: { metaCode?: number | null } | null
    respondeuEm?: Date | null
}

export const isDelivered = (status: RecipientStatus) => status === "entregue" || status === "lida"

export function recipientReason(recipient: RecipientContactInput, now: Date, prazoHoras: number): NotContactedReason {
    switch (recipient.status) {
        case "pendente":
            return "fila"
        case "enviado": {
            const sent = recipient.enviadoEm?.getTime()
            return sent !== undefined && now.getTime() - sent > prazoHoras * 3_600_000 ? "nao_entregue" : "aguardando_entrega"
        }
        case "falha": {
            const code = recipient.falha?.metaCode
            return (typeof code === "number" && META_ERROR_REASON[code]) || "outros"
        }
        default:
            return "outros"
    }
}

export interface ClientContact {
    contatado: boolean
    /** Dia do contato: o envio entregue (a Meta não informa a data da entrega). */
    contatoEm: Date | null
    motivo: NotContactedReason | null
    enviadoEm: Date | null
    lida: boolean
    respondeuEm: Date | null
}

const earliest = (dates: (Date | null | undefined)[]): Date | null =>
    dates.reduce<Date | null>((min, date) => (date && (!min || date < min) ? date : min), null)

/** Junta os envios de um cliente (um por contato) na situação de contato do cliente. */
export function clientContact(recipients: readonly RecipientContactInput[], now: Date, prazoHoras: number): ClientContact {
    const delivered = recipients.filter((recipient) => isDelivered(recipient.status))
    const contatado = delivered.length > 0
    const reasons = contatado ? [] : recipients.map((recipient) => recipientReason(recipient, now, prazoHoras))
    return {
        contatado,
        contatoEm: contatado ? (earliest(delivered.map((recipient) => recipient.enviadoEm)) ?? null) : null,
        motivo: contatado ? null : (REASON_PRIORITY.find((reason) => reasons.includes(reason)) ?? "outros"),
        enviadoEm: earliest(recipients.map((recipient) => recipient.enviadoEm)),
        lida: recipients.some((recipient) => recipient.status === "lida"),
        respondeuEm: earliest(recipients.map((recipient) => recipient.respondeuEm)),
    }
}
