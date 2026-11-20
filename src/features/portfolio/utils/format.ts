import { differenceInCalendarDays, formatDistanceStrict } from "date-fns"
import { ptBR } from "date-fns/locale"
import { formatDay } from "@/features/clients/components/source-panels/panel-format"

/** Textos das linhas da Minha carteira e do Bolsão (pt-BR). */

const daysAgo = (days: number) => (days <= 0 ? "hoje" : days === 1 ? "há 1 dia" : `há ${days} dias`)

/**
 * Dias desde a última compra. A data do ERP chega como meia-noite em UTC (dia sem hora): lê o dia
 * em UTC, como `formatDay`, para não cair no dia anterior no fuso de Brasília.
 */
export function daysSincePurchase(iso: string, now: Date = new Date()): number {
    const [year, month, day] = new Date(iso).toISOString().slice(0, 10).split("-").map(Number)
    return Math.max(0, differenceInCalendarDays(now, new Date(year!, month! - 1, day!)))
}

/** "02/08/2026 · há 80 dias"; sem compra, "Sem registro". */
export function lastPurchaseText(iso: string | null, now: Date = new Date()): string {
    if (!iso) return "Sem registro"
    return `${formatDay(iso)} · ${daysAgo(daysSincePurchase(iso, now))}`
}

/** Tempo no Bolsão: "Há 3 dias", "Há 1 dia", "Hoje". */
export function bolsaoSinceText(iso: string, now: Date = new Date()): string {
    const text = daysAgo(Math.max(0, differenceInCalendarDays(now, new Date(iso))))
    return text.charAt(0).toUpperCase() + text.slice(1)
}

/** "Conversa esperando há 2 horas". */
export function waitingConversationText(iso: string, now: Date = new Date()): string {
    return `Conversa esperando há ${formatDistanceStrict(new Date(iso), now, { locale: ptBR })}`
}

/** "Cascavel/PR · Filial Cascavel" (sem cidade ou filial, só o que houver). */
export function placeText(item: { cidade: string; uf: string; filialNome: string | null }): string {
    const place = [item.cidade, item.uf].filter(Boolean).join("/")
    return [place, item.filialNome].filter(Boolean).join(" · ") || "—"
}
