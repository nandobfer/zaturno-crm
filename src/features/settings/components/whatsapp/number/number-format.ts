import { messagingTierLimit } from "@/features/campaigns/utils/messaging-tier"
import type { CloudApiRegistrationOutcome, WhatsAppNumberStatus } from "@/features/whatsapp/numbers/constants"
export { numberTitle } from "@/features/whatsapp/numbers/title"

/** Rótulos e leitura do número da empresa para a aba WhatsApp — funções puras. */

export const QUALITY_LABEL: Record<string, string> = {
    GREEN: "Alta",
    YELLOW: "Média",
    RED: "Baixa",
    UNKNOWN: "Desconhecida",
    NA: "Não avaliada",
}

export const STATUS_VARIANT: Record<WhatsAppNumberStatus, "success" | "warning" | "destructive"> = {
    conectada: "success",
    em_analise: "warning",
    restrita: "destructive",
    credenciais_invalidas: "destructive",
}

export const CLOUD_API_OUTCOME_LABEL: Record<CloudApiRegistrationOutcome, string> = {
    registered: "Registrado pelo CRM",
    already_registered: "Já estava registrado",
    registered_externally: "Registrado fora do CRM",
}

/** "2.000 destinatários por 24 h", "Sem limite", o valor cru se desconhecido ou `null`. */
export function tierLabel(tier: string | null): string | null {
    if (!tier) return null
    const limit = messagingTierLimit(tier)
    if (limit === null) return "Sem limite"
    return limit === undefined ? tier : `${limit.toLocaleString("pt-BR")} destinatários por 24 h`
}
