import type { CampaignStatus } from "../constants"
import type { DispatchAction } from "./lifecycle"
import { effectiveWindow } from "./schedule-plan"

/**
 * Disparo de campanhas pelo canal WhatsApp do CRM (motor em `dispatch/engine.ts`) — regras PURAS
 * compartilhadas por servidor e telas: janela de envio em Brasília, estado exibido, motivos de
 * pausa/limitação em pt-BR e o avanço do destinatário (só para frente).
 */

const OFFSET_MS = -3 * 3_600_000
const DAY_MS = 86_400_000

/** Estado do disparo (o mesmo vocabulário das telas): derivado do status da campanha. */
export type DispatchState = "scheduled" | "running" | "paused" | "completed" | "aborted"

export function dispatchStateOf(status: CampaignStatus): DispatchState | null {
    switch (status) {
        case "agendada":
            return "scheduled"
        case "em_disparo":
            return "running"
        case "pausada":
            return "paused"
        case "concluida":
        case "ativa":
            return "completed"
        case "abortada":
            return "aborted"
        default:
            return null
    }
}

export const FINAL_STATUSES: readonly CampaignStatus[] = ["concluida", "abortada"]
/** Status em que a campanha tem envios por fazer (o motor olha). */
export const PUBLISHED_STATUSES: readonly CampaignStatus[] = ["agendada", "em_disparo", "pausada"]

export const PAUSE_REASON_LABEL: Record<string, string> = {
    REQUESTED: "Pausada por um usuário do CRM.",
    TEMPLATE_PAUSED: "O template foi pausado pela Meta.",
    TEMPLATE_DISABLED: "O template foi desativado, rejeitado ou excluído na Meta.",
    QUALITY_RED: "A qualidade do número de envio caiu para vermelho na Meta.",
    ACCOUNT_RESTRICTED: "A conta ou o número de envio foi restringido pela Meta.",
    PAYMENT_REQUIRED: "A conta do WhatsApp Business na Meta tem um problema de pagamento.",
    SENDER_UNAVAILABLE: "O número de envio está indisponível (token inválido ou número inativo).",
    PLAN_LIMIT: "Limite do plano atingido: o público passa do saldo de campanhas ou de destinatários do mês. Retome depois que o plano ou o ciclo mudar.",
    LIMITE_GASTO: "Limite mensal de gasto com WhatsApp atingido. Retome depois de aumentar o limite ou quando o ciclo mudar.",
    PLAN_LIMIT_GASTO: "Limite de gasto mensal com WhatsApp do plano atingido. Retome depois que o plano ou o ciclo mudar.",
}

export const THROTTLE_REASON_LABEL: Record<string, string> = {
    MESSAGING_LIMIT_REACHED: "Limite de 24 h do número atingido na Meta: o envio continua quando houver cota.",
    RATE_LIMITED: "A Meta limitou a vazão do número: o envio continua em alguns minutos.",
    META_UNAVAILABLE: "A Meta não está respondendo: o envio continua sozinho quando ela voltar.",
}

export const WARNING_REASON_LABEL: Record<string, string> = {
    QUALITY_YELLOW: "A qualidade do número de envio caiu para amarelo na Meta.",
    ACCOUNT_HEALTH_ISSUE: "A conta na Meta tem uma pendência, mas o número continua enviando.",
}

export const pauseReasonLabel = (motivo: string) => PAUSE_REASON_LABEL[motivo] ?? "Pausada pelo motor de disparo."
export const throttleReasonLabel = (motivo: string) => THROTTLE_REASON_LABEL[motivo] ?? "A Meta está limitando o ritmo do envio."
export const warningReasonLabel = (motivo: string) => WARNING_REASON_LABEL[motivo] ?? "Aviso sobre o número de envio."

/** Pausa automática (não pedida por alguém do CRM): mostra o motivo com destaque. */
export const isAutomaticPause = (motivo: string | null | undefined) => Boolean(motivo && motivo !== "REQUESTED")

/** Ação já cumprida no status atual (ex.: pausar o que já está pausado). */
export const ACTION_TARGET_STATUSES: Record<DispatchAction, readonly CampaignStatus[]> = {
    start: ["em_disparo"],
    pause: ["pausada"],
    resume: ["em_disparo", "agendada"],
    complete: ["concluida"],
    abort: ["abortada"],
}

export type RecipientProgressStatus = "pendente" | "enviado" | "entregue" | "lida" | "falha" | "cancelado" | "excluido"

const RECIPIENT_ORDER = ["pendente", "enviado", "entregue", "lida"] as const

/** Status de onde o destinatário pode chegar a `next` (só avança; falha/cancelado/excluído são finais). */
export function recipientAdvancesFrom(next: Exclude<RecipientProgressStatus, "pendente">): RecipientProgressStatus[] {
    if (next === "cancelado" || next === "excluido") return ["pendente"]
    if (next === "falha") return ["pendente", "enviado", "entregue"]
    return RECIPIENT_ORDER.slice(0, RECIPIENT_ORDER.indexOf(next))
}

/** Intervalo entre envios da campanha (ritmo: `porMinuto` mensagens por minuto, 2–20). */
export const sendIntervalMs = (porMinuto: number) => Math.round(60_000 / Math.min(20, Math.max(2, Math.round(porMinuto))))

/**
 * Próximo instante em que a campanha pode enviar: `now` dentro da janela (dia útil, janela recortada ao
 * horário comercial, Brasília); senão a próxima abertura. `null` = janela vazia.
 */
export function nextSendSlot(now: Date, janela: { de: string; ate: string }): Date | null {
    const window = effectiveWindow(janela)
    if (!window) return null
    const local = new Date(now.getTime() + OFFSET_MS)
    let day = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate())
    const minute = local.getUTCHours() * 60 + local.getUTCMinutes() + local.getUTCSeconds() / 60
    for (let guard = 0; guard < 14; guard += 1) {
        const weekday = new Date(day).getUTCDay()
        if (weekday !== 0 && weekday !== 6) {
            if (guard === 0 && minute >= window.de && minute < window.ate) return now
            if (guard > 0 || minute < window.de) return new Date(day + window.de * 60_000 - OFFSET_MS)
        }
        day += DAY_MS
    }
    return null
}

export interface RecipientRow {
    status: string
    providerMessageId?: string | null
    envio?: { reservadoAte?: Date | null } | null
}

/** Status gravado → estado e entrega exibidos (enviado vira Entregue/Lida/Falha na entrega pela Meta). */
export function recipientView(row: RecipientRow, now = new Date()): { estado: string; entrega: string | null } {
    switch (row.status) {
        case "pendente":
            return { estado: row.envio?.reservadoAte && new Date(row.envio.reservadoAte) > now ? "sending" : "pending", entrega: null }
        case "enviado":
            return { estado: "sent", entrega: "sent" }
        case "entregue":
            return { estado: "sent", entrega: "delivered" }
        case "lida":
            return { estado: "sent", entrega: "read" }
        case "falha":
            return row.providerMessageId ? { estado: "sent", entrega: "failed" } : { estado: "failed", entrega: null }
        case "cancelado":
            return { estado: "cancelled", entrega: null }
        default:
            return { estado: "excluded", entrega: null }
    }
}
