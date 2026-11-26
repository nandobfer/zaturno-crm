import { z } from "zod"
import { CRITERION_DESCRIPTION_MAX, CRITERION_NAME_MAX, CRITERION_WEIGHT_MAX, DISQUALIFY_ACTIONS, REASON_TEXT_MAX } from "./constants"

/** Schemas do Agente Garimpeiro na empresa (ZC-50) — os mesmos na tela (react-hook-form) e na API. */

const objectId = z.string().regex(/^[a-f0-9]{24}$/, "Identificador inválido")

export const criterionInputSchema = z.object({
    nome: z.string().trim().min(1, "Informe o nome do critério").max(CRITERION_NAME_MAX, `Até ${CRITERION_NAME_MAX} caracteres`),
    descricao: z.string().trim().max(CRITERION_DESCRIPTION_MAX, `Até ${CRITERION_DESCRIPTION_MAX} caracteres`).default(""),
    peso: z
        .number({ error: "Informe a pontuação" })
        .int("Use um número inteiro")
        .gt(0, "A pontuação precisa ser maior que 0")
        .max(CRITERION_WEIGHT_MAX, `Máximo ${CRITERION_WEIGHT_MAX}`),
})
export type CriterionInput = z.infer<typeof criterionInputSchema>
export type CriterionFormValues = z.input<typeof criterionInputSchema>

export const criterionPatchSchema = criterionInputSchema.partial().extend({ arquivado: z.boolean().optional() })
export type CriterionPatch = z.infer<typeof criterionPatchSchema>

export const criteriaOrderSchema = z.object({ ids: z.array(objectId).min(1) })

export const disqualificationConfigSchema = z
    .object({ acao: z.enum(DISQUALIFY_ACTIONS), coluna: z.string().trim().min(1).max(60).nullable() })
    .superRefine((value, ctx) => {
        if (value.acao === "mover" && !value.coluna) ctx.addIssue({ code: "custom", path: ["coluna"], message: "Escolha a coluna" })
    })

export const garimpeiroSettingsPatchSchema = z.object({
    pontuacaoMinima: z.number({ error: "Informe um número" }).int("Use um número inteiro").min(0, "Mínimo 0").nullable().optional(),
    colunaDestino: z.string().trim().min(1).max(60).nullable().optional(),
    responsavelId: objectId.nullable().optional(),
    desqualificacao: disqualificationConfigSchema.optional(),
})
export type GarimpeiroSettingsPatch = z.infer<typeof garimpeiroSettingsPatchSchema>

export const garimpeiroToggleSchema = z.object({ ativo: z.boolean() })

/** Motivo cadastrado à mão (ZC-52): o texto da pessoa é gravado como veio, sem a redação da IA. */
export const reasonInputSchema = z.object({
    texto: z.string().trim().min(3, "Descreva o motivo (ao menos 3 caracteres)").max(REASON_TEXT_MAX, `Até ${REASON_TEXT_MAX} caracteres`),
})
export type ReasonInput = z.infer<typeof reasonInputSchema>

/** Editar o texto e/ou arquivar/reativar; o patch vazio é recusado. */
export const reasonPatchSchema = z
    .object({ texto: reasonInputSchema.shape.texto.optional(), arquivado: z.boolean().optional() })
    .superRefine((value, ctx) => {
        if (value.texto === undefined && value.arquivado === undefined) ctx.addIssue({ code: "custom", path: ["texto"], message: "Informe o texto ou se o motivo fica arquivado" })
    })
export type ReasonPatch = z.infer<typeof reasonPatchSchema>

/** Desqualificar: um motivo ativo existente OU um texto novo (obrigatório um dos dois). */
export const disqualifyLeadSchema = z
    .object({
        motivoId: objectId.optional(),
        texto: z.string().trim().max(REASON_TEXT_MAX, `Até ${REASON_TEXT_MAX} caracteres`).optional(),
    })
    .superRefine((value, ctx) => {
        if (!value.motivoId && !value.texto) ctx.addIssue({ code: "custom", path: ["texto"], message: "Informe o motivo da desqualificação" })
    })
export type DisqualifyLeadInput = z.infer<typeof disqualifyLeadSchema>

export const runsQuerySchema = z.object({
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(200).default(50),
    empresa: z.string().trim().max(80).optional(),
})
