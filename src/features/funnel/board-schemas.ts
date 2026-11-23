import { z } from "zod"
import { COLUMN_DESCRIPTION_MAX, COLUMN_ICON_KEYS, COLUMN_KEY_PATTERN, COLUMN_NAME_MAX, MAX_FUNNEL_COLUMNS } from "./board"

/** Schemas do quadro configurável do funil (ZC-29): mesmos na API, no formulário e no MCP. */

const HEX_COLOR = /^#[0-9A-F]{6}$/
const HEX_COLOR_MESSAGE = "Use o formato #RRGGBB (ex.: #7C3AED)"

/** Cor `#RRGGBB` (aceita minúsculas e espaços nas pontas). */
export const hexColorSchema = z
    .string({ error: HEX_COLOR_MESSAGE })
    .trim()
    .transform((value) => value.toUpperCase())
    .pipe(z.string().regex(HEX_COLOR, HEX_COLOR_MESSAGE))

/** Chave de uma coluna do quadro (etapa do lead). A existência é validada contra o quadro da empresa no serviço. */
export const stageKeySchema = z.string({ error: "Informe a etapa" }).trim().regex(COLUMN_KEY_PATTERN, "Etapa inválida").describe("Chave da coluna do funil da empresa (consulte funil_quadro_ler)")

/** Campos editáveis de uma coluna (as regras valem só para colunas de andamento; nas demais são ignoradas). */
export const columnInputSchema = z.object({
    nome: z.string().trim().min(1, "Informe o nome").max(COLUMN_NAME_MAX, `Máximo de ${COLUMN_NAME_MAX} caracteres`),
    cor: hexColorSchema,
    icone: z.enum(COLUMN_ICON_KEYS, { message: "Escolha um ícone" }),
    descricao: z.string().trim().max(COLUMN_DESCRIPTION_MAX, `Máximo de ${COLUMN_DESCRIPTION_MAX} caracteres`),
    permiteCriacao: z.boolean(),
    cancelaCotacoes: z.boolean(),
    exigeJustificativa: z.boolean(),
})
export type ColumnInput = z.infer<typeof columnInputSchema>

/** Criar coluna: os campos e, opcionalmente, a coluna logo antes dela (`afterKey`). */
export const createColumnSchema = columnInputSchema.extend({ afterKey: z.string().max(60).nullable().optional() })
export type CreateColumnInput = z.infer<typeof createColumnSchema>

export const updateColumnSchema = columnInputSchema.partial().refine((value) => Object.keys(value).length > 0, "Nada para alterar")
export type UpdateColumnInput = z.infer<typeof updateColumnSchema>

/** Nova ordem completa das colunas do kanban. */
export const reorderColumnsSchema = z.object({ ordem: z.array(z.string().max(60)).min(1, "Informe a ordem das colunas").max(MAX_FUNNEL_COLUMNS, `O funil tem no máximo ${MAX_FUNNEL_COLUMNS} colunas`) })

/** Automações do funil: chaves de colunas de andamento; a entrada é obrigatória, as demais podem ser desligadas (`null`). */
export const automationsSchema = z
    .object({
        entrada: stageKeySchema,
        resposta: stageKeySchema.nullable(),
        primeiraCotacao: stageKeySchema.nullable(),
    })
    .superRefine((value, ctx) => {
        if (value.resposta && value.resposta === value.entrada) ctx.addIssue({ code: "custom", path: ["resposta"], message: "A resposta do cliente precisa levar para outra coluna, diferente da entrada" })
        if (value.primeiraCotacao && value.primeiraCotacao === value.entrada) ctx.addIssue({ code: "custom", path: ["primeiraCotacao"], message: "A primeira cotação precisa levar para outra coluna, diferente da entrada" })
    })
export type AutomationsInput = z.infer<typeof automationsSchema>
