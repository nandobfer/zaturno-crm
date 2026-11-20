import { z } from "zod"
import { VISIT_FIELD_TYPE_LABELS, VISIT_MAX_PHOTOS, type VisitFieldType } from "../constants"

/**
 * Formulário da visita (issue #51, puro): a empresa monta os campos (Configurações › Carteira › Visitas) e o
 * check-out responde. O mesmo schema confere as respostas na tela e no servidor.
 */

export interface VisitFormField {
    id: string
    nome: string
    tipo: VisitFieldType
    obrigatorio: boolean
    opcoes: string[]
}

export type VisitAnswerValue = string | number | boolean | string[] | null

const REQUIRED = "Campo obrigatório"

function fieldSchema(field: VisitFormField): z.ZodType<VisitAnswerValue | undefined> {
    const optional = <T extends z.ZodType>(schema: T) => (field.obrigatorio ? schema : schema.nullable().optional())
    switch (field.tipo) {
        case "texto":
            return field.obrigatorio ? z.string({ message: REQUIRED }).trim().min(1, REQUIRED).max(200, "Máximo de 200 caracteres") : z.string().trim().max(200, "Máximo de 200 caracteres").nullable().optional()
        case "texto_longo":
            return field.obrigatorio ? z.string({ message: REQUIRED }).trim().min(1, REQUIRED).max(2000, "Máximo de 2.000 caracteres") : z.string().trim().max(2000, "Máximo de 2.000 caracteres").nullable().optional()
        case "numero":
            return optional(z.number({ message: field.obrigatorio ? REQUIRED : "Informe um número" }).finite())
        case "escolha":
            return optional(z.string({ message: "Escolha uma opção" }).refine((value) => field.opcoes.includes(value), "Escolha uma opção"))
        case "multipla": {
            const base = z.array(z.string().refine((value) => field.opcoes.includes(value), "Opção inválida"))
            return field.obrigatorio ? base.min(1, "Escolha ao menos uma opção") : base.nullable().optional()
        }
        case "sim_nao":
            return optional(z.boolean({ message: "Responda sim ou não" }))
        case "fotos": {
            const base = z.array(z.string().min(1)).max(VISIT_MAX_PHOTOS, `Até ${VISIT_MAX_PHOTOS} fotos`)
            return field.obrigatorio ? base.min(1, "Anexe ao menos uma foto") : base.nullable().optional()
        }
    }
}

/** Schema das respostas (`{ campoId: valor }`) para os campos configurados. */
export function visitAnswersSchema(fields: readonly VisitFormField[]) {
    return z.object(Object.fromEntries(fields.map((field) => [field.id, fieldSchema(field)])))
}

/** Valor vazio (não respondido). */
export function isEmptyAnswer(value: unknown): boolean {
    return value === undefined || value === null || value === "" || (Array.isArray(value) && value.length === 0)
}

/** Resposta como texto para o detalhe e a auditoria ("Sim", "A, B"). */
export function answerText(tipo: VisitFieldType, value: unknown): string {
    if (isEmptyAnswer(value)) return "Não respondido"
    if (tipo === "sim_nao") return value ? "Sim" : "Não"
    if (tipo === "fotos") return `${(value as string[]).length} foto(s)`
    if (Array.isArray(value)) return value.join(", ")
    if (typeof value === "number") return value.toLocaleString("pt-BR")
    return String(value)
}

export const fieldTypeLabel = (tipo: VisitFieldType) => VISIT_FIELD_TYPE_LABELS[tipo]

/** Id novo de campo/motivo (estável, gravado). */
export function newFieldId(): string {
    return `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`
}
