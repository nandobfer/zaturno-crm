import type { QueueFlag } from "@/features/conversations/utils/queues"
import type { TeamCardKey } from "./types"

/** Rótulos das filas de ação (FR-046) exibidas no "Meu dia". */
export const QUEUE_LABEL: Record<QueueFlag, string> = {
    sla_estourado: "SLA estourado",
    sem_responsavel_aguardando: "Sem responsável aguardando",
    janela_expirando: "Janela expirando",
    aguardando_resposta: "Aguardando resposta",
    janela_fechada_cotacao: "Janela fechada com cotação",
    abandonada: "Abandonadas",
    parada: "Paradas",
}

/** Motivo de cada item de "Próximas ações" (singular). */
export const NEXT_ACTION_REASON: Record<QueueFlag, string> = {
    sla_estourado: "SLA estourado",
    sem_responsavel_aguardando: "Sem responsável",
    janela_expirando: "Janela expirando",
    aguardando_resposta: "Aguardando resposta",
    janela_fechada_cotacao: "Janela fechada com cotação",
    abandonada: "Abandonada",
    parada: "Parada",
}

export const TEAM_CARD_ORDER: readonly TeamCardKey[] = ["aguardando", "sla_estourado", "sem_responsavel", "abandonadas", "paradas"]

export const TEAM_CARD_LABEL: Record<TeamCardKey, string> = {
    aguardando: "Aguardando",
    sla_estourado: "SLA estourado",
    sem_responsavel: "Sem responsável",
    abandonadas: "Abandonadas",
    paradas: "Paradas",
}

/** Cartões que sinalizam problema (destaque vermelho quando > 0). */
export const TEAM_CARD_CRITICAL: ReadonlySet<TeamCardKey> = new Set(["sla_estourado", "sem_responsavel", "abandonadas"])
