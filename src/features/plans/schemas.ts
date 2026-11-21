import { z } from "zod"
import { PLAN_AUDIENCE_MAX, PLAN_BENEFIT_MAX, PLAN_BENEFITS_MAX, PLAN_NAME_MAX, PLAN_PERIODS, PLAN_PRICE_MAX } from "./constants"

/** Um plano (mesmo schema no formulário e na API). */
export const planSchema = z.strictObject({
    id: z.string().trim().min(1).max(64),
    nome: z.string().trim().min(1, "Informe o nome do plano").max(PLAN_NAME_MAX, `Use no máximo ${PLAN_NAME_MAX} caracteres`),
    publico: z.string().trim().max(PLAN_AUDIENCE_MAX, `Use no máximo ${PLAN_AUDIENCE_MAX} caracteres`),
    preco: z
        .number({ error: "Informe o preço" })
        .min(0, "O preço não pode ser negativo")
        .max(PLAN_PRICE_MAX, "Preço acima do permitido")
        .refine((value) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-6, "Use no máximo dois decimais"),
    periodo: z.enum(PLAN_PERIODS, { error: "Escolha o período" }),
    beneficios: z
        .array(z.string().trim().min(1, "Descreva o benefício").max(PLAN_BENEFIT_MAX, `Use no máximo ${PLAN_BENEFIT_MAX} caracteres`))
        .min(1, "Inclua ao menos um benefício")
        .max(PLAN_BENEFITS_MAX, `Use no máximo ${PLAN_BENEFITS_MAX} benefícios`),
    destaque: z.boolean(),
    ativo: z.boolean(),
})
export type PlanInput = z.infer<typeof planSchema>

/** Lista inteira, na ordem de exibição: ao menos um plano (sem limite máximo) e no máximo um em destaque. */
export const plansListSchema = z
    .array(planSchema)
    .min(1, "Cadastre ao menos um plano")
    .refine((planos) => planos.filter((plano) => plano.destaque).length <= 1, "Só um plano pode ter o selo \"Mais escolhido\"")
    .refine((planos) => new Set(planos.map((plano) => plano.id)).size === planos.length, "Planos repetidos")

export const plansUpdateSchema = z.strictObject({ planos: plansListSchema, version: z.number().int().min(0) })
export type PlansUpdateInput = z.infer<typeof plansUpdateSchema>
