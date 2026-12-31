import { CalendarClock, FileText, Hourglass, ListChecks, MapPinned, UserX, Wallet, type LucideIcon } from "lucide-react"
import { differenceInCalendarDays, differenceInHours, differenceInMinutes, parseISO } from "date-fns"
import { brasiliaDay } from "@/features/offers/constants"
import { ALERT_BANDS, type ActiveAlertType, type AlertBand, type AlertTab, type AlertView } from "../constants"
import type { AlertDto } from "../types"

export const ALERT_TYPE_ICONS: Record<ActiveAlertType, LucideIcon> = {
    atividade_vencida: ListChecks,
    lead_sem_responsavel: UserX,
    proposta_sem_resposta: FileText,
    lead_parado: Hourglass,
    visita_atrasada: MapPinned,
    sem_proxima_acao: CalendarClock,
    marketing_falhas:ListChecks,marketing_credencial:CalendarClock,marketing_queda:Hourglass,
    custo_whatsapp: Wallet,
}

/** "há 2 dias", "há 3 horas", "há 5 minutos", "agora". */
export function timeAgo(value: string, now: Date = new Date()): string {
    const date = new Date(value)
    const hours = differenceInHours(now, date)
    const days = Math.floor(hours / 24)
    if (days >= 1) return `há ${days} ${days === 1 ? "dia" : "dias"}`
    if (hours >= 1) return `há ${hours} ${hours === 1 ? "hora" : "horas"}`
    const minutes = differenceInMinutes(now, date)
    return minutes >= 1 ? `há ${minutes} ${minutes === 1 ? "minuto" : "minutos"}` : "agora"
}

/** "Aberto há N dias" e afins, no detalhe. */
export function alertSituation(alert: Pick<AlertDto, "status" | "abertoEm">, now: Date = new Date()): string {
    if (alert.status === "fechou_sozinho") return "Fechou sozinho"
    if (alert.status === "resolvido") return "Resolvido"
    if (alert.status === "ignorado") return "Ignorado"
    const days = differenceInCalendarDays(parseISO(brasiliaDay(now)), parseISO(brasiliaDay(alert.abertoEm)))
    return days >= 1 ? `Aberto há ${days} ${days === 1 ? "dia" : "dias"}` : "Aberto hoje"
}

/** Faixas do painel do sino, só as que têm alertas, na ordem Agir agora → Atenção → Acompanhar. */
export function groupByBand(alerts: readonly AlertDto[]): Array<{ faixa: AlertBand; itens: AlertDto[] }> {
    return ALERT_BANDS.map((faixa) => ({ faixa, itens: alerts.filter((alert) => alert.faixa === faixa) })).filter((group) => group.itens.length > 0)
}

/**
 * O que o "Ignorar os N filtrados" alcança (#287), ou `null` quando a faixa não aparece: só na aba Abertos,
 * com um Tipo escolhido, com a permissão e com alertas na contagem.
 */
export function bulkIgnoreTarget(input: {
    aba: AlertTab
    visao: AlertView
    tipo: ActiveAlertType | ""
    responsavel: string
    canBulk: boolean
    abertos: number
    responsaveis: ReadonlyArray<{ id: string; nome: string }>
}): { tipo: ActiveAlertType; quantidade: number; quem: string } | null {
    if (input.aba !== "abertos" || !input.tipo || !input.canBulk || input.abertos <= 0) return null
    const quem =
        input.visao === "meus"
            ? "Seus alertas"
            : !input.responsavel
              ? "Toda a equipe"
              : input.responsavel === "sem"
                ? "Sem responsável"
                : (input.responsaveis.find((person) => person.id === input.responsavel)?.nome ?? "Responsável filtrado")
    return { tipo: input.tipo, quantidade: input.abertos, quem }
}

/** Os marcados na lista (#287), ou `null` sem nenhum; o Tipo só aparece quando todos são do mesmo. */
export function selectionTarget(alerts: ReadonlyArray<Pick<AlertDto, "tipo">>): { tipo?: ActiveAlertType; quantidade: number; quem: string } | null {
    const [first] = alerts
    if (!first) return null
    const sameType = alerts.every((alert) => alert.tipo === first.tipo)
    return { ...(sameType ? { tipo: first.tipo } : {}), quantidade: alerts.length, quem: "Selecionados na lista" }
}
