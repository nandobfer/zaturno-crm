import { z } from "zod"
import { normalizeText } from "@/lib/constants/ufs"
import { PAYMENT_CONDITION_LIMITS as L, PAYMENT_CONDITION_VALUE_MODES } from "./constants"

/** Schemas das condições de pagamento (API e formulário de Configurações › Produtos). Módulo puro. */

/** Chave estável do nome: "À vista / 28dd" → `a_vista_28dd`, "6X" → `6x` (vira `valores.{chave}` no preço). */
export function paymentConditionKeyFromLabel(rotulo: string): string {
    return (
        normalizeText(rotulo)
            .replace(/[^a-z0-9]+/g, "_")
            .replace(/^_+|_+$/g, "")
            .slice(0, 40)
            .replace(/_+$/, "") || "condicao"
    )
}

const rotulo = z.string().trim().min(1, "Informe o nome da condição").max(L.rotulo, `Máximo de ${L.rotulo} caracteres`)

/** Criação. Com 1 parcela o valor informado é sempre o total (à vista, 28 dias…). */
export const paymentConditionInputSchema = z
    .object({
        rotulo,
        parcelas: z
            .number({ message: "Informe o número de parcelas" })
            .int("Informe um número inteiro")
            .min(1, "Mínimo de 1 parcela")
            .max(L.parcelas, `Máximo de ${L.parcelas} parcelas`),
        valorInformado: z.enum(PAYMENT_CONDITION_VALUE_MODES).default("parcela"),
    })
    .transform((value) => ({ ...value, valorInformado: value.parcelas === 1 ? ("total" as const) : value.valorInformado }))
export type PaymentConditionInput = z.input<typeof paymentConditionInputSchema>
export type PaymentConditionData = z.output<typeof paymentConditionInputSchema>

/** Edição: só o nome; `arquivado` arquiva/restaura. Parcelas e valor informado não mudam. */
export const paymentConditionUpdateSchema = z.object({
    rotulo: rotulo.optional(),
    arquivado: z.boolean().optional(),
})
export type PaymentConditionUpdate = z.output<typeof paymentConditionUpdateSchema>

export const paymentConditionReorderSchema = z.object({
    ids: z.array(z.string().regex(/^[a-f0-9]{24}$/i, "Identificador inválido")),
})
