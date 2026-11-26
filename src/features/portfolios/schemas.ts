import { z } from "zod"
import { objectIdSchema } from "@/features/clients/schemas"
import { PURCHASE_STATUSES } from "@/features/clients/constants"
import { PURCHASE_RULE_PERIODS, PURCHASE_RULE_PRODUCTS_MAX } from "@/features/purchase-history/utils/purchase-rules"
import { MOTIVO_MAX, MOTIVO_MIN, PORTFOLIO_BATCH_MAX, PORTFOLIO_SELECTION_MAX, RETURN_DAYS_MAX, SALE_TRIAL_DAYS_MAX } from "./constants"

/** Schemas da tela Carteiras (issue #88): os MESMOS na API e nos formulários. */

const daySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe a data")

export const motivoSchema = z
    .string()
    .trim()
    .min(MOTIVO_MIN, `Escreva o motivo com pelo menos ${MOTIVO_MIN} caracteres`)
    .max(MOTIVO_MAX, `O motivo pode ter no máximo ${MOTIVO_MAX} caracteres`)

/** Devolução ao Bolsão (Configurações › Carteira). */
export const returnSettingsSchema = z
    .object({
        ativa: z.boolean(),
        diasSemContato: z.number({ error: "Informe os dias sem contato" }).int("Use um número inteiro").min(1, "Informe ao menos 1 dia").max(RETURN_DAYS_MAX, `No máximo ${RETURN_DAYS_MAX} dias`),
        diasAviso: z.number({ error: "Informe os dias de aviso" }).int("Use um número inteiro").min(1, "Informe ao menos 1 dia").max(RETURN_DAYS_MAX, `No máximo ${RETURN_DAYS_MAX} dias`),
    })
    .refine((value) => value.diasAviso < value.diasSemContato, { message: "Os dias de aviso devem ser menores que os dias sem contato", path: ["diasAviso"] })
export type ReturnSettingsInput = z.infer<typeof returnSettingsSchema>

/** Configurações › Carteira › Prazo para vender cliente do Bolsão (issue #245). */
export const saleTrialSettingsSchema = z
    .object({
        ativo: z.boolean(),
        dias: z.number({ error: "Informe os dias para vender" }).int("Use um número inteiro").min(1, "Informe ao menos 1 dia").max(SALE_TRIAL_DAYS_MAX, `No máximo ${SALE_TRIAL_DAYS_MAX} dias`),
        diasAviso: z.number({ error: "Informe os dias de aviso" }).int("Use um número inteiro").min(1, "Informe ao menos 1 dia").max(SALE_TRIAL_DAYS_MAX, `No máximo ${SALE_TRIAL_DAYS_MAX} dias`),
    })
    .refine((value) => value.diasAviso < value.dias, { message: "Os dias de aviso devem ser menores que os dias para vender", path: ["diasAviso"] })
export type SaleTrialSettingsInput = z.infer<typeof saleTrialSettingsSchema>

/** Nova cobertura: titular, provisório e período (dias de Brasília, inclusivos). */
export const coverageInputSchema = z
    .object({
        titularId: objectIdSchema.or(z.literal("")).refine((value) => value !== "", "Escolha o vendedor titular"),
        provisorioId: objectIdSchema.or(z.literal("")).refine((value) => value !== "", "Escolha o vendedor provisório"),
        inicio: daySchema,
        fim: daySchema,
    })
    .refine((value) => !value.titularId || value.titularId !== value.provisorioId, { message: "Escolha um provisório diferente do titular", path: ["provisorioId"] })
    .refine((value) => !value.inicio || !value.fim || value.fim >= value.inicio, { message: "A data fim deve ser igual ou posterior à data início", path: ["fim"] })
export type CoverageInput = z.infer<typeof coverageInputSchema>

export const coveragePreviewSchema = z.object({ titularId: objectIdSchema, provisorioId: objectIdSchema })

/** Transferência em lote: um bloco de clientes para um vendedor. */
export const transferSchema = z.object({
    clientIds: z.array(objectIdSchema).min(1, "Selecione ao menos um cliente").max(PORTFOLIO_BATCH_MAX),
    paraId: objectIdSchema,
})
export type TransferInput = z.infer<typeof transferSchema>

export const transferPreviewSchema = z.object({
    clientIds: z.array(objectIdSchema).min(1, "Selecione ao menos um cliente").max(PORTFOLIO_SELECTION_MAX),
    paraId: objectIdSchema,
})
export type TransferPreviewInput = z.infer<typeof transferPreviewSchema>

/** Lista de clientes da tela Carteiras. */
export const portfoliosClientsQuerySchema = z.object({
    busca: z.string().trim().max(120).optional(),
    vendedor: z.array(z.union([objectIdSchema, z.literal("sem")])).max(100).optional(),
    filial: z.array(objectIdSchema).max(100).optional(),
    cidade: z.array(z.string().trim().min(1).max(120)).max(50).optional(),
    compras: z.array(z.enum(PURCHASE_STATUSES)).optional(),
    alerta: z.array(z.enum(["perto_bolsao"])).optional(),
    /** "Comprou o produto": os produtos (qualquer um vale) e o período em meses. */
    produtos: z.array(objectIdSchema).max(PURCHASE_RULE_PRODUCTS_MAX).optional(),
    meses: z.coerce
        .number()
        .refine((value) => (PURCHASE_RULE_PERIODS as readonly number[]).includes(value), `Período inválido: use ${PURCHASE_RULE_PERIODS.join(", ")} meses`)
        // A lista aparece no JSON Schema das ferramentas (assistente/MCP).
        .meta({ enum: [...PURCHASE_RULE_PERIODS], description: `Período de "Comprou o produto", em meses: ${PURCHASE_RULE_PERIODS.join(", ")}` })
        .default(12),
    offset: z.coerce.number().int().min(0).max(100_000).default(0),
    limit: z.coerce.number().int().min(1).max(200).default(50),
})
export type PortfoliosClientsQuery = z.infer<typeof portfoliosClientsQuerySchema>

/** "Pedir para minha carteira": um cliente específico, com motivo. */
export const requestClientSchema = z.object({ clientId: objectIdSchema, motivo: motivoSchema })
export type RequestClientInput = z.infer<typeof requestClientSchema>

/** "Pedir mais clientes": motivo, quantidade e cidades de preferência. */
export const requestMoreSchema = z.object({
    motivo: motivoSchema,
    quantidade: z.number({ error: "Informe a quantidade" }).int("Use um número inteiro").min(1, "Informe ao menos 1 cliente").max(500, "No máximo 500 clientes").nullable().optional(),
    cidades: z.array(z.string().trim().min(1).max(120)).max(20, "Escolha até 20 cidades").default([]),
})
export type RequestMoreInput = z.input<typeof requestMoreSchema>
export type RequestMoreData = z.infer<typeof requestMoreSchema>

export const rejectRequestSchema = z.object({ motivo: motivoSchema })
export type RejectRequestInput = z.infer<typeof rejectRequestSchema>

export const fulfillRequestSchema = z.object({ clientIds: z.array(objectIdSchema).min(1, "Selecione ao menos um cliente").max(PORTFOLIO_BATCH_MAX) })
