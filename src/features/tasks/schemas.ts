import { z } from "zod"
import { objectIdSchema } from "@/features/clients/schemas"
import { AGENDA_VIEWS } from "@/features/agenda/constants"
import { DAY_PATTERN } from "@/features/agenda/utils/brasilia-time"

/** Tarefa (issue #89): o mesmo schema no formulário e na API. */

const tituloSchema = z.string().trim().min(3, "Informe ao menos 3 caracteres").max(120, "Máximo de 120 caracteres")
const prazoSchema = z.string({ message: "Informe o prazo" }).regex(DAY_PATTERN, "Informe o prazo")

export const taskInputSchema = z.object({
    titulo: tituloSchema,
    clientId: objectIdSchema.or(z.literal("")).refine((value) => value !== "", "Escolha o cliente"),
    prazo: prazoSchema,
    /** Vazio = a própria pessoa. Outro responsável exige "Ver Tarefas e Agenda da equipe". */
    responsavelId: objectIdSchema.nullable().optional(),
    leadId: objectIdSchema.nullable().optional(),
})
export type TaskInput = z.input<typeof taskInputSchema>
export type TaskData = z.output<typeof taskInputSchema>

/** Edição (sem padrões: o que não vier não muda). */
export const taskUpdateSchema = z.object({ titulo: tituloSchema, prazo: prazoSchema, leadId: objectIdSchema.nullable() }).partial()
export type TaskUpdateData = z.output<typeof taskUpdateSchema>

export const taskPostponeSchema = z.object({ prazo: prazoSchema })
export type TaskPostponeData = z.output<typeof taskPostponeSchema>

export const taskCancelSchema = z.object({ motivo: z.string().trim().min(3, "Informe o motivo (ao menos 3 caracteres)").max(300, "Máximo de 300 caracteres") })
export type TaskCancelData = z.output<typeof taskCancelSchema>

export const taskReassignSchema = z.object({ responsavelId: objectIdSchema })
export type TaskReassignData = z.output<typeof taskReassignSchema>

/** Situação da lista, na ordem das abas (ZC-40): "pendentes" = abertas e atrasadas. */
export const TASK_SITUATIONS = ["todas", "atrasadas", "pendentes", "concluidas", "canceladas"] as const
export type TaskSituation = (typeof TASK_SITUATIONS)[number]
export const TASK_SITUATION_LABELS: Record<TaskSituation, string> = {
    pendentes: "Pendentes",
    atrasadas: "Atrasadas",
    concluidas: "Concluídas",
    canceladas: "Canceladas",
    todas: "Todas",
}

/** Situações aceitas na API: as da tela Tarefas e "ate_hoje" (abertas com prazo até hoje, bloco do Meu dia). */
export const TASK_QUERY_SITUATIONS = [...TASK_SITUATIONS, "ate_hoje"] as const
export type TaskQuerySituation = (typeof TASK_QUERY_SITUATIONS)[number]

export const taskQuerySchema = z.object({
    visao: z.enum(AGENDA_VIEWS).default("minha"),
    situacao: z.enum(TASK_QUERY_SITUATIONS).default("pendentes"),
    busca: z.string().trim().max(120).optional(),
    vendedor: z.array(objectIdSchema).max(100).optional(),
    clientId: objectIdSchema.optional(),
    offset: z.coerce.number().int().min(0).max(100_000).default(0),
    limit: z.coerce.number().int().min(1).max(200).default(50),
})
export type TaskQuery = z.infer<typeof taskQuerySchema>
