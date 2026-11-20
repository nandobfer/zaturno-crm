import { z } from "zod"
import { objectIdSchema } from "@/features/clients/schemas"
import { COLOR_TOKENS } from "@/lib/constants/color-palette"
import { AGENDA_VIEWS } from "./constants"
import { DAY_PATTERN, HOUR_PATTERN, minutesOf } from "./utils/brasilia-time"

/** Compromissos e tipos de compromisso (issue #89): o mesmo schema no formulário e na API. */

export const END_BEFORE_START_MESSAGE = "O fim deve ser depois do início."

const daySchema = z.string({ message: "Informe a data" }).regex(DAY_PATTERN, "Informe a data")
const hourSchema = (label: string) => z.string({ message: `Informe o ${label}` }).regex(HOUR_PATTERN, `Informe o ${label}`)

const timeFields = { data: daySchema, inicio: hourSchema("início"), fim: hourSchema("fim") }

/** A data fim do compromisso deve ser posterior ao início: o erro fica no campo Fim. */
function refineEnd(value: { inicio?: string; fim?: string }, ctx: z.RefinementCtx) {
    if (!value.inicio || !value.fim || !HOUR_PATTERN.test(value.inicio) || !HOUR_PATTERN.test(value.fim)) return
    if (minutesOf(value.fim) <= minutesOf(value.inicio)) ctx.addIssue({ code: "custom", message: END_BEFORE_START_MESSAGE, path: ["fim"] })
}

const appointmentFields = z.object({
    tipo: z.string().trim().min(1, "Escolha o tipo"),
    clientId: objectIdSchema.or(z.literal("")).refine((value) => value !== "", "Escolha o cliente"),
    ...timeFields,
    observacoes: z.string().trim().max(1000, "Máximo de 1.000 caracteres").optional(),
    /** Vazio = a própria pessoa. Outro responsável exige "Ver Tarefas e Agenda da equipe". */
    responsavelId: objectIdSchema.nullable().optional(),
    leadId: objectIdSchema.nullable().optional(),
})

export const appointmentInputSchema = appointmentFields.superRefine(refineEnd)
export type AppointmentInput = z.input<typeof appointmentInputSchema>
export type AppointmentData = z.output<typeof appointmentInputSchema>

/** Edição (sem padrões). Hora informada sozinha é conferida no serviço contra a gravada. */
export const appointmentUpdateSchema = appointmentFields.omit({ clientId: true, responsavelId: true }).partial().superRefine(refineEnd)
export type AppointmentUpdateData = z.output<typeof appointmentUpdateSchema>

/** Arrastar na Agenda: novo dia, início e fim. */
export const appointmentRescheduleSchema = z.object(timeFields).superRefine(refineEnd)
export type AppointmentRescheduleData = z.output<typeof appointmentRescheduleSchema>

export const appointmentCancelSchema = z.object({ motivo: z.string().trim().max(300, "Máximo de 300 caracteres").optional() })
export type AppointmentCancelData = z.output<typeof appointmentCancelSchema>

export const appointmentReassignSchema = z.object({ responsavelId: objectIdSchema })

export const appointmentQuerySchema = z
    .object({
        visao: z.enum(AGENDA_VIEWS).default("minha"),
        de: daySchema.optional(),
        ate: daySchema.optional(),
        vendedor: z.array(objectIdSchema).max(100).optional(),
        clientId: objectIdSchema.optional(),
        /** Só os próximos (a partir de agora), na ficha do cliente. */
        proximos: z.enum(["1"]).optional(),
        limit: z.coerce.number().int().min(1).max(500).default(500),
    })
    .refine((value) => !value.de || !value.ate || value.de <= value.ate, { message: "Período inválido", path: ["ate"] })
export type AppointmentQuery = z.infer<typeof appointmentQuerySchema>

/** Tipo de compromisso da empresa (Configurações › Carteira). */
export const appointmentTypeInputSchema = z.object({
    nome: z.string().trim().min(2, "Informe ao menos 2 caracteres").max(40, "Máximo de 40 caracteres"),
    cor: z.enum(COLOR_TOKENS as [string, ...string[]], { message: "Escolha a cor" }),
    ativo: z.boolean().default(true),
})
export type AppointmentTypeInput = z.input<typeof appointmentTypeInputSchema>
export type AppointmentTypeData = z.output<typeof appointmentTypeInputSchema>

/** Edição: sem padrões (o que não vier não muda). */
export const appointmentTypeUpdateSchema = z.object({ nome: appointmentTypeInputSchema.shape.nome, cor: appointmentTypeInputSchema.shape.cor, ativo: z.boolean() }).partial()
export type AppointmentTypeUpdateData = z.output<typeof appointmentTypeUpdateSchema>
