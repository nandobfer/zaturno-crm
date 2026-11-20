import { differenceInCalendarDays, format, startOfDay } from "date-fns"
import type { MessageDto, TimelineItemDto, TimelineResponse } from "../types"

/**
 * Utilitários puros da linha do tempo da conversa (cache do TanStack Query e renderização).
 * As páginas chegam da MAIS NOVA para a mais antiga (`pages[0]` = mensagens recentes); cada
 * página vem em ordem crescente. Mesclar sempre por `id`, sem duplicar (reconexão, eco do
 * próprio envio via tempo real).
 */

export const TEMP_ID_PREFIX = "temp-"
export const isTempId = (id: string) => id.startsWith(TEMP_ID_PREFIX)

export interface TimelineCache {
    pages: TimelineResponse[]
    pageParams: Array<string | undefined>
}

const byDate = (a: TimelineItemDto, b: TimelineItemDto) => new Date(a.em).getTime() - new Date(b.em).getTime()

/** Linha do tempo única em ordem crescente, sem itens repetidos (o mais recente prevalece). */
export function flattenTimeline(pages: readonly TimelineResponse[] | undefined): TimelineItemDto[] {
    const seen = new Map<string, TimelineItemDto>()
    for (const page of [...(pages ?? [])].reverse()) for (const item of page.items) seen.set(`${item.kind}:${item.id}`, item)
    return [...seen.values()].sort(byDate)
}

/** Insere ou substitui uma mensagem na página mais recente. `replaceId` troca a temporária. */
export function upsertMessage(cache: TimelineCache | undefined, message: MessageDto, replaceId?: string): TimelineCache | undefined {
    if (!cache || cache.pages.length === 0) return cache
    const drop = new Set([message.id, ...(replaceId ? [replaceId] : [])])
    let replaced = false
    const pages = cache.pages.map((page) => {
        const items = page.items.flatMap((item) => {
            if (item.kind !== "message" || !drop.has(item.id)) return [item]
            if (replaced) return []
            replaced = true
            return [message]
        })
        return { ...page, items }
    })
    if (!replaced) pages[0] = { ...pages[0]!, items: [...pages[0]!.items, message] }
    return { ...cache, pages }
}

export function patchMessage(cache: TimelineCache | undefined, id: string, patch: Partial<MessageDto>): TimelineCache | undefined {
    if (!cache) return cache
    return {
        ...cache,
        pages: cache.pages.map((page) => ({ ...page, items: page.items.map((item) => (item.kind === "message" && item.id === id ? { ...item, ...patch } : item)) })),
    }
}

/** Remove uma mensagem (ex.: balão otimista de um envio recusado antes de sair). */
export function removeMessage(cache: TimelineCache | undefined, id: string): TimelineCache | undefined {
    if (!cache) return cache
    return { ...cache, pages: cache.pages.map((page) => ({ ...page, items: page.items.filter((item) => item.kind !== "message" || item.id !== id) })) }
}

/** Rótulo do divisor de data do WhatsApp: "Hoje", "Ontem" ou dd/mm/aaaa. */
export function dayLabel(value: Date | string, now = new Date()): string {
    const date = new Date(value)
    const diff = differenceInCalendarDays(startOfDay(now), startOfDay(date))
    if (diff === 0) return "Hoje"
    if (diff === 1) return "Ontem"
    return format(date, "dd/MM/yyyy")
}

export type TimelineRow =
    | { type: "divider"; key: string; label: string }
    | { type: "message"; key: string; message: MessageDto; firstOfSequence: boolean; isLastMessage: boolean; chosenButtonId: string | null }
    | { type: "event"; key: string; event: Extract<TimelineItemDto, { kind: "event" }> }

/**
 * Linhas prontas para renderizar: divisores por dia, cauda só no primeiro balão da sequência do
 * mesmo lado, marca da última MENSAGEM (botões ativos só nela — FR-038) e o botão escolhido
 * (primeira resposta de botão depois da mensagem com botões).
 */
export function buildTimelineRows(items: readonly TimelineItemDto[], now = new Date()): TimelineRow[] {
    const rows: TimelineRow[] = []
    const messages = items.filter((item): item is MessageDto => item.kind === "message")
    const lastMessageId = messages.at(-1)?.id ?? null
    let lastDay: string | null = null
    let previousSide: string | null = null
    items.forEach((item, index) => {
        const day = format(new Date(item.em), "yyyy-MM-dd")
        if (day !== lastDay) {
            rows.push({ type: "divider", key: `d-${day}`, label: dayLabel(item.em, now) })
            lastDay = day
            previousSide = null
        }
        if (item.kind === "event") {
            rows.push({ type: "event", key: `e-${item.id}`, event: item })
            previousSide = null
            return
        }
        let chosenButtonId: string | null = null
        if (item.tipo === "interactive_buttons") {
            for (const next of items.slice(index + 1)) {
                if (next.kind !== "message") continue
                if (next.tipo === "interactive_buttons") break
                if (next.tipo === "button_reply") {
                    chosenButtonId = next.botaoRespondidoId
                    break
                }
            }
        }
        rows.push({ type: "message", key: `m-${item.id}`, message: item, firstOfSequence: previousSide !== item.direcao, isLastMessage: item.id === lastMessageId, chosenButtonId })
        previousSide = item.direcao
    })
    return rows
}
