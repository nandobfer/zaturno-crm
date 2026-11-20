import { z } from "zod"
import { brasiliaDay } from "@/features/offers/constants"
import { UNCLOSED_PERIOD_SHORTCUTS, UNCLOSED_PRODUCTS_MAX, UNCLOSED_REASONS, UNCLOSED_SITUATIONS } from "./constants"

/**
 * Recortes da cotação não fechada (GO-DEV-968), os mesmos no Segmento, nos públicos prontos e na Lista do
 * funil. Todos opcionais: o objeto vazio traz todo cliente com cotação não fechada, em qualquer data.
 */

const objectId = z.string().regex(/^[a-f0-9]{24}$/i, "Identificador inválido")
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida")
const money = z.number().min(0, "Informe um valor positivo").max(1_000_000_000_000)

/** Período da data de envio: atalho relativo (resolvido no dia do cálculo) ou "Entre datas"; vazio = qualquer data. */
export const unclosedPeriodSchema = z
    .object({
        atalho: z.enum(UNCLOSED_PERIOD_SHORTCUTS).nullable().optional(),
        de: day.nullable().optional(),
        ate: day.nullable().optional(),
    })
    .superRefine((period, ctx) => {
        if (period.atalho) return
        if (!period.de && !period.ate) return
        const today = brasiliaDay(new Date())
        if (!period.de) ctx.addIssue({ code: "custom", message: "Informe a data De", path: ["de"] })
        if (!period.ate) ctx.addIssue({ code: "custom", message: "Informe a data Até", path: ["ate"] })
        if (period.de && period.ate && period.de > period.ate) ctx.addIssue({ code: "custom", message: "De não pode ser depois de Até", path: ["ate"] })
        if (period.ate && period.ate > today) ctx.addIssue({ code: "custom", message: "Até não pode ser depois de hoje", path: ["ate"] })
    })

export const unclosedValueSchema = z
    .object({ de: money.nullable(), ate: money.nullable() })
    .refine((value) => value.de === null || value.ate === null || value.de <= value.ate, { message: "De não pode ser maior que Até", path: ["ate"] })

/**
 * Filtro ligado = objeto. Sem recortes ele é `{ periodo: null }` (nulo = qualquer data): um objeto vazio sumiria
 * na gravação do Mongoose (`minimize`) e desligaria o filtro sem aviso.
 */
export const unclosedQuoteFilterSchema = z
    .object({
        periodo: unclosedPeriodSchema.nullable().optional(),
        situacoes: z.array(z.enum(UNCLOSED_SITUATIONS)).max(UNCLOSED_SITUATIONS.length).optional(),
        motivos: z.array(z.enum(UNCLOSED_REASONS)).max(UNCLOSED_REASONS.length).optional(),
        productIds: z.array(objectId).max(UNCLOSED_PRODUCTS_MAX, `Máximo de ${UNCLOSED_PRODUCTS_MAX} produtos`).optional(),
        valor: unclosedValueSchema.nullable().optional(),
    })
    .superRefine((filter, ctx) => {
        // Só as cotações Perdidas têm motivo: motivo com apenas Vencida marcada nunca traz ninguém.
        const onlyExpired = filter.situacoes?.length === 1 && filter.situacoes[0] === "vencida"
        if (onlyExpired && filter.motivos?.length) ctx.addIssue({ code: "custom", message: "Motivo da perda só vale para cotações Perdidas", path: ["motivos"] })
    })
export type UnclosedQuoteFilter = z.infer<typeof unclosedQuoteFilterSchema>
export type UnclosedPeriod = z.infer<typeof unclosedPeriodSchema>
