import { z } from "zod"
import { GOAL_VALUE_TYPES } from "./constants"

/** Tipo de meta (Configurações › Metas): mesmo schema no formulário e na API. */
export const goalTypeInputSchema = z.object({
    nome: z.string().trim().min(3, "Informe ao menos 3 caracteres").max(60, "Máximo de 60 caracteres"),
    tipoValor: z.enum(GOAL_VALUE_TYPES, { message: "Escolha o tipo do valor" }),
    ativo: z.boolean().default(true),
})
export type GoalTypeInput = z.input<typeof goalTypeInputSchema>
export type GoalTypeData = z.output<typeof goalTypeInputSchema>

/**
 * Edição: nos tipos padrão só o nome e o ativo mudam (o tipo do valor é ignorado). Sem `.default()`: no PATCH parcial
 * um campo ausente não pode reativar o tipo.
 */
export const goalTypeUpdateSchema = goalTypeInputSchema.extend({ ativo: z.boolean() }).partial()
