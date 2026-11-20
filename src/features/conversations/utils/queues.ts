import { BUSINESS_MINUTES_PER_DAY, businessMinutesBetween } from "./business-time"

/**
 * Filas de atendimento (FR-045/FR-046), calculadas sobre os campos desnormalizados da conversa.
 * `vez = "nos"` significa que devemos a próxima mensagem (cliente aguardando).
 */

export const SLA_FIRST_RESPONSE_MINUTES = 60
const EXPIRING_MS = 2 * 3_600_000
const STALE_MS = 3 * 86_400_000

export type QueueFlag =
    | "sla_estourado"
    | "sem_responsavel_aguardando"
    | "janela_expirando"
    | "aguardando_resposta"
    | "janela_fechada_cotacao"
    | "abandonada"
    | "parada"

/** Prioridade de "Próximas ações" (mais urgente primeiro). */
export const QUEUE_PRIORITY: readonly QueueFlag[] = [
    "sla_estourado",
    "sem_responsavel_aguardando",
    "janela_expirando",
    "aguardando_resposta",
    "janela_fechada_cotacao",
    "abandonada",
    "parada",
]

export interface QueueInput {
    responsavelId: string | null
    assumidaEm: Date | string | null
    vez: "cliente" | "nos" | null
    primeiraRespostaPendenteDesde: Date | string | null
    janelaExpiraEm: Date | string | null
    ultimaMensagemEm: Date | string | null
    ultimaInteracaoClienteEm: Date | string | null
    hasOpenQuote: boolean
}

const date = (value: Date | string | null) => (value ? new Date(value) : null)

/**
 * SLA de primeira resposta: 60 minutos comerciais em conversas ASSUMIDAS; o tempo sem
 * responsável não conta contra o vendedor (conta a partir do maior entre pendência e assunção).
 */
export function slaMinutesElapsed(input: Pick<QueueInput, "responsavelId" | "assumidaEm" | "primeiraRespostaPendenteDesde">, now: Date): number | null {
    const pending = date(input.primeiraRespostaPendenteDesde)
    const taken = date(input.assumidaEm)
    if (!input.responsavelId || !pending || !taken) return null
    return businessMinutesBetween(new Date(Math.max(pending.getTime(), taken.getTime())), now)
}

export function classifyConversation(input: QueueInput, now = new Date()): QueueFlag[] {
    const flags: QueueFlag[] = []
    const expires = date(input.janelaExpiraEm)
    const lastMessage = date(input.ultimaMensagemEm)
    const lastClient = date(input.ultimaInteracaoClienteEm)
    const waiting = input.vez === "nos"

    const sla = slaMinutesElapsed(input, now)
    if (sla !== null && sla > SLA_FIRST_RESPONSE_MINUTES) flags.push("sla_estourado")
    if (!input.responsavelId && waiting) flags.push("sem_responsavel_aguardando")
    if (expires && expires.getTime() > now.getTime() && expires.getTime() - now.getTime() <= EXPIRING_MS) flags.push("janela_expirando")
    if (waiting) flags.push("aguardando_resposta")
    if (expires && expires.getTime() <= now.getTime() && input.hasOpenQuote) flags.push("janela_fechada_cotacao")
    const abandoned = waiting && lastClient !== null && businessMinutesBetween(lastClient, now) > 2 * BUSINESS_MINUTES_PER_DAY
    if (abandoned) flags.push("abandonada")
    if (!abandoned && lastMessage && now.getTime() - lastMessage.getTime() >= STALE_MS) flags.push("parada")
    return flags
}

/**
 * Ordem de "Próximas ações" do "Meu dia" (FR-064): janela expirando, SLA, janela fechada com
 * cotação, abandonadas, aguardando, paradas.
 */
export const NEXT_ACTIONS_PRIORITY: readonly QueueFlag[] = [
    "janela_expirando",
    "sla_estourado",
    "janela_fechada_cotacao",
    "abandonada",
    "aguardando_resposta",
    "parada",
]

/** Flag mais urgente na ordem informada; `null` sem pendência. */
export function mostUrgent(flags: readonly QueueFlag[], priority: readonly QueueFlag[] = QUEUE_PRIORITY): QueueFlag | null {
    return priority.find((flag) => flags.includes(flag)) ?? null
}
