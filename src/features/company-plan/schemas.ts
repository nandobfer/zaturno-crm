import { z } from "zod"

/** Troca do plano de uma empresa pela administração da plataforma (`planoId: null` = seguir o plano padrão). */
export const companyPlanUpdateSchema = z
    .strictObject({
        planoId: z.string().trim().min(1).max(64).nullable(),
        cobranca: z.enum(["mensal", "anual"], { error: "Escolha a cobrança" }),
    })
    .transform((value) => (value.planoId === null ? { ...value, cobranca: "mensal" as const } : value))
export type CompanyPlanUpdateInput = z.output<typeof companyPlanUpdateSchema>
export type CompanyPlanUpdateFormInput = z.input<typeof companyPlanUpdateSchema>
