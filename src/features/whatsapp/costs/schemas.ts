import { z } from "zod"
import { usageRangeFields } from "@/features/integrations/usage-range"
import { SERVICE_FREE_TIER_ITEM, SPEND_ACTIONS } from "./constants"

/** Schemas dos custos do WhatsApp (ZC-45): os mesmos na API, nos formulários e nas ferramentas do MCP. */

const OBJECT_ID = /^[0-9a-f]{24}$/i
const DAY = /^\d{4}-\d{2}-\d{2}$/

const decimals = (value: number, max: number) => Math.abs(Math.round(value * 10 ** max) - value * 10 ** max) < 1e-6

export const PRICE_MAX = 1000
export const SPEND_LIMIT_MAX = 100_000_000

/** Uma linha alterada da tabela de preços: valor vazio = "Sem preço definido"; 0 é válido. */
export const pricingRowInputSchema = z
    .object({
        item: z
            .string()
            .trim()
            .min(1, "Informe a categoria")
            .max(60)
            .regex(/^[A-Za-z_]+$/, "Categoria inválida")
            .transform((value) => (value.toLowerCase() === SERVICE_FREE_TIER_ITEM ? SERVICE_FREE_TIER_ITEM : value.toUpperCase())),
        valor: z.number({ error: "Informe um número" }).min(0, "O valor não pode ser negativo").max(PRICE_MAX, "Valor acima do permitido").nullable(),
        vigenteDesde: z.string().regex(DAY, "Informe a data de vigência"),
    })
    .superRefine((row, ctx) => {
        if (row.valor === null) {
            if (row.item === SERVICE_FREE_TIER_ITEM) ctx.addIssue({ code: "custom", path: ["valor"], message: "Informe a franquia (0 para nenhuma)" })
            return
        }
        if (row.item === SERVICE_FREE_TIER_ITEM) {
            if (!Number.isInteger(row.valor)) ctx.addIssue({ code: "custom", path: ["valor"], message: "Use um número inteiro de mensagens" })
        } else if (!decimals(row.valor, 4)) ctx.addIssue({ code: "custom", path: ["valor"], message: "Use no máximo quatro casas decimais" })
        if (Number.isNaN(new Date(`${row.vigenteDesde}T03:00:00.000Z`).getTime())) ctx.addIssue({ code: "custom", path: ["vigenteDesde"], message: "Data de vigência inválida" })
    })

export const pricingSaveSchema = z
    .object({ linhas: z.array(pricingRowInputSchema).min(1, "Altere ao menos um preço").max(50) })
    .refine((input) => new Set(input.linhas.map((row) => `${row.item}:${row.vigenteDesde}`)).size === input.linhas.length, {
        message: "A mesma categoria aparece duas vezes com a mesma vigência",
        path: ["linhas"],
    })
export type PricingSaveInput = z.infer<typeof pricingSaveSchema>
export type PricingRowInput = z.input<typeof pricingRowInputSchema>

/** Período e número dos custos da empresa (número vazio = todos). */
export const costsQuerySchema = z
    .object({
        ...usageRangeFields,
        numero: z.preprocess((value) => (value === "" || value === null ? undefined : value), z.string().regex(OBJECT_ID, "Número inválido").optional()),
    })
    .refine((query) => !query.from || !query.to || new Date(query.from) <= new Date(query.to), { message: "O início do período deve ser anterior ao fim", path: ["to"] })
export type CostsQuery = z.infer<typeof costsQuerySchema>

/** "Definir limite mensal" (R2): um limite por vez, com o próprio comportamento ao atingir. */
export const spendLimitInputSchema = z
    .object({
        escopo: z.enum(["empresa", "numero"], { error: "Escolha o escopo" }),
        numeroId: z.string().regex(OBJECT_ID, "Número inválido").optional(),
        limite: z.number({ error: "Informe um valor" }).min(0, "O limite não pode ser negativo").max(SPEND_LIMIT_MAX, "Valor acima do permitido").nullable(),
        aoAtingir: z.enum(SPEND_ACTIONS, { error: "Escolha o que acontece ao atingir" }),
    })
    .superRefine((input, ctx) => {
        if (input.escopo === "numero" && !input.numeroId) ctx.addIssue({ code: "custom", path: ["numeroId"], message: "Escolha o número" })
        if (input.limite !== null && !decimals(input.limite, 2)) ctx.addIssue({ code: "custom", path: ["limite"], message: "Use no máximo dois decimais" })
    })
export type SpendLimitInput = z.infer<typeof spendLimitInputSchema>
