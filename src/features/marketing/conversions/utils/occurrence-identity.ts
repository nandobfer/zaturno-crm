import type { ConversionFact } from "../constants"

interface IdentityInput {
    acontecimento: ConversionFact
    leadId: unknown
    referencia?: string | null
    appointmentId?: unknown
}

/**
 * Identidade comercial do marco, única por empresa: não depende do nome do evento, da versão da regra, do destino nem
 * da tentativa. Dois eventos que apontam para o mesmo fato dividem a mesma ocorrência.
 */
export function occurrenceIdentity({ acontecimento, leadId, referencia, appointmentId }: IdentityInput): string {
    if (acontecimento === "criacao_lead" && referencia?.startsWith("meta-lead:")) return referencia
    if (acontecimento === "compromisso") return `compromisso:${String(appointmentId)}`
    if (acontecimento === "entrada_coluna") return `coluna:${String(leadId)}:${referencia}`
    return `${acontecimento}:${String(leadId)}`
}
