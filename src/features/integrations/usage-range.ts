import { endOfDay, format, isValid, parseISO, startOfDay } from "date-fns"
import { z } from "zod"

/**
 * Período das abas "Consumo" das integrações (provedores de IA, Storage S3) — módulo PURO, usado
 * pela tela, pelas rotas e pelas agregações.
 */

const optionalInstant = z.preprocess(
    (value) => (value === "" || value === null ? undefined : value),
    z.iso.datetime({ offset: true, error: "Data inválida" }).optional(),
)

/** Campos do período, para abas que acrescentam filtros próprios (ex.: chave de API na IA). */
export const usageRangeFields = { from: optionalInstant, to: optionalInstant }

/** Regra do período (início antes do fim), reaproveitável por schemas que estendem os campos. */
export function refineUsageRange(query: { from?: string; to?: string }, ctx: z.RefinementCtx): void {
    if (query.from && query.to && new Date(query.from) > new Date(query.to)) ctx.addIssue({ code: "custom", message: "O início do período deve ser anterior ao fim", path: ["to"] })
}

export const usageRangeQuerySchema = z
    .object(usageRangeFields)
    .refine((query) => !query.from || !query.to || new Date(query.from) <= new Date(query.to), {
        message: "O início do período deve ser anterior ao fim",
        path: ["to"],
    })
export type UsageRangeQuery = z.infer<typeof usageRangeQuerySchema>

/** Datas do calendário são locais; a API recebe instantes ISO, incluindo o dia final inteiro. */
export function usageRangeQuery(from: string, to: string): UsageRangeQuery | null {
    const convert = (value: string, end: boolean): string | undefined | null => {
        if (!value) return undefined
        if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null
        const date = parseISO(value)
        if (!isValid(date) || format(date, "yyyy-MM-dd") !== value) return null
        return (end ? endOfDay(date) : startOfDay(date)).toISOString()
    }
    const start = convert(from, false)
    const end = convert(to, true)
    if (start === null || end === null) return null
    const parsed = usageRangeQuerySchema.safeParse({ from: start, to: end })
    return parsed.success ? parsed.data : null
}

/** Filtro de `createdAt` do Mongo para o período (vazio = sem filtro). */
export function usageCreatedAtFilter(query: UsageRangeQuery): { createdAt?: { $gte?: Date; $lte?: Date } } {
    if (!query.from && !query.to) return {}
    return {
        createdAt: {
            ...(query.from ? { $gte: new Date(query.from) } : {}),
            ...(query.to ? { $lte: new Date(query.to) } : {}),
        },
    }
}

export const formatUsageCount = (value: number) => new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 }).format(Math.round(value))
