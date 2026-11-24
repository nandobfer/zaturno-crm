import { z } from "zod"
import { HOUR_PATTERN, minutesOf } from "@/features/agenda/utils/brasilia-time"
import { MORNING_SUMMARY_SOURCE_TYPES } from "./utils/morning-summary-catalog"

/** Meu dia e resumo matinal (issue #90): os mesmos schemas no formulário e na API. */

const variableSourceSchema = z.object({
    tipo: z.enum(MORNING_SUMMARY_SOURCE_TYPES),
    campo: z.string().trim().max(60).optional(),
    valor: z.string().trim().max(300).optional(),
})

export const morningSummarySettingsSchema = z
    .object({
    ativo: z.boolean(),
    horario: z
        .string({ message: "Informe o horário" })
        .regex(HOUR_PATTERN, "Informe o horário")
        .refine((value) => minutesOf(value) % 15 === 0, "Escolha um horário de 15 em 15 minutos"),
    dias: z
        .array(z.number().int().min(0).max(6))
        .min(1, "Escolha ao menos um dia")
        .transform((dias) => [...new Set(dias)].sort((a, b) => a - b)),
    /** Número de WhatsApp que envia o resumo (ZC-37); obrigatório com o resumo ligado. */
    whatsappNumberId: z.string().regex(/^[a-f0-9]{24}$/i, "Escolha o número de envio").nullable().default(null),
    /** Template aprovado do número de envio, com o mapa de variáveis; `null` = só texto (janela de 24 h aberta). */
    template: z.object({ templateId: z.string().trim().min(1), variaveis: z.record(z.string(), variableSourceSchema) }).nullable(),
    })
    .superRefine((value, ctx) => {
        if (value.ativo && !value.whatsappNumberId) ctx.addIssue({ code: "custom", path: ["whatsappNumberId"], message: "Escolha o número de envio" })
    })
export type MorningSummarySettingsInput = z.input<typeof morningSummarySettingsSchema>
export type MorningSummarySettingsData = z.output<typeof morningSummarySettingsSchema>

/** Preferências do vendedor no Meu dia: receber o resumo matinal. O celular é editado só no "Meu perfil" (#298). */
export const myDayPreferencesSchema = z.object({
    receberResumo: z.boolean(),
})
export type MyDayPreferencesInput = z.input<typeof myDayPreferencesSchema>
export type MyDayPreferencesData = z.output<typeof myDayPreferencesSchema>
