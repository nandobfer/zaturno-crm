import type { ConversionFact } from "../constants"

interface IdentityInput {
    acontecimento: ConversionFact
    leadId: unknown
    referencia?: string | null
    appointmentId?: unknown
    submissaoId?: unknown
}

/**
 * Identidade comercial do marco, única por empresa: não depende do nome do evento, da versão da regra, do destino nem
 * da tentativa. Dois eventos que apontam para o mesmo fato dividem a mesma ocorrência.
 */
export function occurrenceIdentity({ acontecimento, leadId, referencia, appointmentId, submissaoId }: IdentityInput): string {
    if (acontecimento === "criacao_lead" && referencia?.startsWith("meta-lead:")) return referencia
    if (acontecimento === "compromisso") return `compromisso:${String(appointmentId)}`
    // Cada envio é um fato, mesmo no lead já aberto; a mescla de leads não junta dois envios (ZC-99).
    if (acontecimento === "submissao_site") return `formulario:${String(submissaoId)}`
    if (acontecimento === "entrada_coluna") return `coluna:${String(leadId)}:${referencia}`
    return `${acontecimento}:${String(leadId)}`
}
