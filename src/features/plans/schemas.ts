import { z } from "zod"
import { plansListSchemaFor, plansUpdateSchemaFor } from "@nandobfer/integracoes/planos"
import { PLAN_AUDIENCE_MAX, PLAN_BENEFIT_MAX, PLAN_BENEFITS_MAX, PLAN_LIMIT_MAX, PLAN_NAME_MAX, PLAN_PRICE_MAX } from "./constants"
import { PLAN_FEATURE_IDS, PLAN_FEATURES } from "./features"
import { annualPricesMatch } from "./utils/annual-price"
import { SUBSCRIBE_BUTTON_TEXT_MAX } from "@/features/billing/constants"

const twoDecimals = (value: number) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-6

const priceSchema = (label: string) =>
    z
        .number({ error: `Informe o ${label}` })
        .min(0, "O preço não pode ser negativo")
        .max(PLAN_PRICE_MAX, "Preço acima do permitido")
        .refine(twoDecimals, "Use no máximo dois decimais")

/** Um benefício: o rótulo exibido e a feature real que ele limita (`valor: null` = "Ilimitado"). */
export const planBenefitSchema = z
    .strictObject({
        rotulo: z.string().trim().min(1, "Descreva o benefício").max(PLAN_BENEFIT_MAX, `Use no máximo ${PLAN_BENEFIT_MAX} caracteres`),
        feature: z.enum(PLAN_FEATURE_IDS, { error: "Escolha a feature" }),
        valor: z.number({ error: "Informe o valor" }).min(0, "O valor não pode ser negativo").max(PLAN_LIMIT_MAX, "Valor acima do permitido").nullable(),
    })
    .superRefine((benefit, ctx) => {
        const def = PLAN_FEATURES[benefit.feature]
        if (benefit.valor === null) {
            if (!def.allowsUnlimited) ctx.addIssue({ code: "custom", path: ["valor"], message: def.kind === "disponibilidade" ? "Diga se o plano inclui o recurso" : "Informe o preço da vaga adicional" })
            return
        }
        if (def.kind === "preco" || def.kind === "gasto") {
            if (!twoDecimals(benefit.valor)) ctx.addIssue({ code: "custom", path: ["valor"], message: "Use no máximo dois decimais" })
            return
        }
        if (def.kind === "disponibilidade") {
            if (benefit.valor !== 0 && benefit.valor !== 1) ctx.addIssue({ code: "custom", path: ["valor"], message: "Use 1 (incluído) ou 0 (não incluído)" })
            return
        }
        if (!Number.isInteger(benefit.valor)) ctx.addIssue({ code: "custom", path: ["valor"], message: "Use um número inteiro" })
        else if (benefit.valor < def.min) ctx.addIssue({ code: "custom", path: ["valor"], message: `O mínimo é ${def.min} ou "Ilimitado"` })
    })
export type PlanBenefitInput = z.infer<typeof planBenefitSchema>

/** Um plano (mesmo schema no formulário e na API). */
export const planSchema = z
    .strictObject({
        id: z.string().trim().min(1).max(64),
        nome: z.string().trim().min(1, "Informe o nome do plano").max(PLAN_NAME_MAX, `Use no máximo ${PLAN_NAME_MAX} caracteres`),
        publico: z.string().trim().max(PLAN_AUDIENCE_MAX, `Use no máximo ${PLAN_AUDIENCE_MAX} caracteres`),
        precoMensal: priceSchema("preço mensal"),
        precoAnualMensal: priceSchema("preço por mês no anual"),
        precoAnualTotal: priceSchema("total do ano"),
        beneficios: z.array(planBenefitSchema).min(1, "Inclua ao menos um benefício").max(PLAN_BENEFITS_MAX, `Use no máximo ${PLAN_BENEFITS_MAX} benefícios`),
        destaque: z.boolean(),
        padrao: z.boolean(),
        ativo: z.boolean(),
    })
    .superRefine((plan, ctx) => {
        if (!annualPricesMatch(plan.precoAnualMensal, plan.precoAnualTotal)) {
            ctx.addIssue({ code: "custom", path: ["precoAnualTotal"], message: "O total do ano não confere com o valor por mês no anual" })
        }
        const seen = new Set<string>()
        plan.beneficios.forEach((benefit, index) => {
            if (seen.has(benefit.feature)) ctx.addIssue({ code: "custom", path: ["beneficios", index, "feature"], message: "Esta feature já está em outro benefício" })
            seen.add(benefit.feature)
        })
        if (plan.padrao && !plan.ativo) ctx.addIssue({ code: "custom", path: ["ativo"], message: "O plano padrão precisa estar ativo" })
    })
export type PlanInput = z.infer<typeof planSchema>

/**
 * Lista inteira, na ordem de exibição: ao menos um plano, exatamente um padrão (ativo) e no máximo um em destaque. As
 * regras da lista são do módulo `/planos` da biblioteca (ZC-76); os campos de cada plano são do Zaturno.
 */
export const plansListSchema = plansListSchemaFor(planSchema)

/** Limiares de alerta globais (%): o primeiro ponto sempre antes do segundo. O bloqueio é sempre em 100%. */
export const planThresholdsSchema = z
    .strictObject({
        alerta: z.number().int().min(1).max(99),
        critico: z.number().int().min(1).max(99),
    })
    .refine((value) => value.alerta < value.critico, { message: "O primeiro ponto precisa ficar antes do segundo", path: ["critico"] })
export type PlanThresholds = z.infer<typeof planThresholdsSchema>

/** Texto do botão de assinatura dos cards de plano (landing e app), de 1 a 30 caracteres. */
export const subscribeButtonTextSchema = z
    .string()
    .trim()
    .min(1, "Informe o texto do botão")
    .max(SUBSCRIBE_BUTTON_TEXT_MAX, `Use no máximo ${SUBSCRIBE_BUTTON_TEXT_MAX} caracteres`)

export const plansUpdateSchema = plansUpdateSchemaFor({
    plan: planSchema,
    extras: {
        limiares: planThresholdsSchema,
        /** Ausente = mantém o texto gravado. */
        textoBotaoAssinatura: subscribeButtonTextSchema.optional(),
    },
})
export type PlansUpdateInput = z.infer<typeof plansUpdateSchema>
