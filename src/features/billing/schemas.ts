import { z } from "zod"
import { isValidCnpj, onlyDigits } from "./utils/cnpj"

/** Schemas da cobrança (ZC-23): os mesmos no formulário e na API. */

export const billingCycleSchema = z.enum(["mensal", "anual"], { error: "Escolha a cobrança mensal ou anual" })

/** Dados de cobrança da empresa (a empresa é a cliente pagante, identificada pelo CNPJ). */
export const billingDataSchema = z.strictObject({
    razaoSocial: z.string().trim().min(2, "Informe a razão social").max(120, "Use no máximo 120 caracteres"),
    cnpj: z
        .string()
        .trim()
        .min(1, "Informe o CNPJ")
        .refine(isValidCnpj, "CNPJ inválido")
        .transform(onlyDigits),
    email: z.string().trim().min(1, "Informe o e-mail de cobrança").email("E-mail inválido").max(160, "Use no máximo 160 caracteres"),
    celular: z
        .string()
        .trim()
        .min(1, "Informe o celular")
        .refine((value) => /^\d{10,11}$/.test(onlyDigits(value)), "Celular inválido: use DDD + número")
        .transform(onlyDigits),
})
export type BillingDataInput = z.input<typeof billingDataSchema>
export type BillingData = z.output<typeof billingDataSchema>

/** Assinar um plano. O preço confirmado é o que a pessoa viu: mudou no caminho, o servidor pede nova confirmação. */
export const planCheckoutSchema = z.strictObject({
    planoId: z.string().trim().min(1).max(64),
    ciclo: billingCycleSchema,
    precoCentavos: z.number().int().min(0).optional(),
})
export type PlanCheckoutInput = z.infer<typeof planCheckoutSchema>

/** Comprar um bloco de vagas: mínimo 1, sem teto (D20). */
export const seatsCheckoutSchema = z.strictObject({
    quantidade: z.number({ error: "Informe a quantidade" }).int("Use um número inteiro").min(1, "Compre ao menos 1 vaga"),
    precoCentavos: z.number().int().min(0).optional(),
})
export type SeatsCheckoutInput = z.infer<typeof seatsCheckoutSchema>

/** Troca entre planos pagos do mesmo ciclo (vale a partir da próxima cobrança). */
export const planChangeSchema = z.strictObject({ planoId: z.string().trim().min(1).max(64) })
export type PlanChangeInput = z.infer<typeof planChangeSchema>

export const portalSchema = z.strictObject({ assinaturaId: z.string().trim().min(1).max(64) })
