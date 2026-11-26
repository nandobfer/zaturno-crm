import { z } from "zod"
import { COLOR_TOKENS, type ColorToken } from "@/lib/constants/color-palette"
import {
    ANALYSIS_WINDOWS,
    CLASS_NAME_MAX,
    CLASS_NAME_MIN,
    CLASSES_MAX,
    CLASSES_MIN,
    CLASSIFICADOR_SIGNALS,
    INDICATION_REASONS,
    MIN_PURCHASES_MAX,
    REPURCHASE_PERIODS,
    REPURCHASE_STATUSES,
    TOLERANCE_MAX,
    VARIETY_BASES,
    type SignalWeights,
} from "./constants"

/**
 * Schemas do Agente Classificador (mesmos na tela e na API). Nenhum schema de gravação tem `.default()`
 * no topo: o PATCH só altera o que veio.
 */

const objectId = z.string().regex(/^[a-f0-9]{24}$/i, "Identificador inválido")
const weight = z.number({ error: "Informe um número" }).int("Use um número inteiro").min(0, "Mínimo 0%").max(100, "Máximo 100%")

export const weightsSchema = z.object(Object.fromEntries(CLASSIFICADOR_SIGNALS.map((signal) => [signal, weight])) as Record<(typeof CLASSIFICADOR_SIGNALS)[number], typeof weight>)

export const weightsSum = (pesos: SignalWeights) => CLASSIFICADOR_SIGNALS.reduce((sum, signal) => sum + (Number(pesos[signal]) || 0), 0)
export const weightsSumMessage = (sum: number) => `Os pesos somam ${sum}%. Ajuste para 100%.`

const janelaSchema = z.union([z.literal(ANALYSIS_WINDOWS[0]), z.literal(ANALYSIS_WINDOWS[1]), z.literal(ANALYSIS_WINDOWS[2])], { error: "Escolha 6, 12 ou 24 meses" })

/** O que a Variedade conta: famílias ou produtos distintos. */
export const varietyBaseSchema = z.enum(VARIETY_BASES, { error: "Escolha famílias ou produtos" })

/** Aba Sinais e pesos: janela de análise, pesos (somam 100%) e o que a Variedade conta. */
export const signalsSectionSchema = z
    .object({
        janelaMeses: janelaSchema,
        pesos: weightsSchema,
        /** Ausente no PATCH = mantém o gravado. */
        variedadeBase: varietyBaseSchema.optional(),
    })
    .superRefine((value, ctx) => {
        const sum = weightsSum(value.pesos)
        if (sum !== 100) ctx.addIssue({ code: "custom", path: ["pesos"], message: weightsSumMessage(sum) })
    })
export type SignalsSection = z.infer<typeof signalsSectionSchema>

export const classSchema = z.object({
    /** Ausente em classe nova (o servidor gera); presente mantém a identidade (histórico e filtros). */
    id: objectId.optional(),
    nome: z.string().trim().min(CLASS_NAME_MIN, `Use de ${CLASS_NAME_MIN} a ${CLASS_NAME_MAX} caracteres`).max(CLASS_NAME_MAX, `Use de ${CLASS_NAME_MIN} a ${CLASS_NAME_MAX} caracteres`),
    cor: z.enum(COLOR_TOKENS as [ColorToken, ...ColorToken[]], { error: "Escolha uma cor da paleta" }),
    notaMin: z.number({ error: "Informe a nota mínima" }).int("Use um número inteiro").min(0, "Mínimo 0").max(100, "Máximo 100"),
})
export type ClassInput = z.infer<typeof classSchema>

export const duplicateMinMessage = (nota: number) => `Já existe uma classe com nota mínima ${nota}.`

/** Aba Classes: 2 a 6, notas mínimas distintas, a mais baixa em 0. */
export const classesSectionSchema = z
    .object({
        classes: z.array(classSchema).min(CLASSES_MIN, `Cadastre ao menos ${CLASSES_MIN} classes`).max(CLASSES_MAX, `Cadastre no máximo ${CLASSES_MAX} classes`),
    })
    .superRefine((value, ctx) => {
        const seen = new Set<number>()
        value.classes.forEach((item, index) => {
            if (seen.has(item.notaMin)) ctx.addIssue({ code: "custom", path: ["classes", index, "notaMin"], message: duplicateMinMessage(item.notaMin) })
            seen.add(item.notaMin)
        })
        if (value.classes.length && !value.classes.some((item) => item.notaMin === 0)) {
            const lowest = value.classes.reduce((min, item, index) => (item.notaMin < value.classes[min]!.notaMin ? index : min), 0)
            ctx.addIssue({ code: "custom", path: ["classes", lowest, "notaMin"], message: "A classe mais baixa começa em 0, para que todo cliente com nota tenha uma classe." })
        }
    })
export type ClassesSection = z.infer<typeof classesSectionSchema>

/** Aba Recompra: período da frequência média (o mesmo da #5) e tolerância. */
export const repurchaseSectionSchema = z.object({
    periodoMeses: z.union([z.literal(REPURCHASE_PERIODS[0]), z.literal(REPURCHASE_PERIODS[1])]),
    tolerancia: z.number({ error: "Informe um número" }).int("Use um número inteiro").min(0, "Mínimo 0%").max(TOLERANCE_MAX, `Máximo ${TOLERANCE_MAX}%`),
    minimoCompras: z.number({ error: "Informe um número" }).int("Use um número inteiro").min(2, "Mínimo de 2 compras").max(MIN_PURCHASES_MAX, `Máximo de ${MIN_PURCHASES_MAX} compras`),
})
export type RepurchaseSection = z.infer<typeof repurchaseSectionSchema>

/** Configuração completa (leitura e prévia). */
export const classificadorConfigSchema = z.object({
    janelaMeses: janelaSchema,
    pesos: weightsSchema,
    variedadeBase: varietyBaseSchema,
    classes: z.array(classSchema),
    recompra: repurchaseSectionSchema,
})
export type ClassificadorConfig = z.infer<typeof classificadorConfigSchema>

/** PATCH: uma ou mais seções; `confirmar` aceita remover a classe dos filtros das campanhas em rascunho. */
export const settingsPatchSchema = z
    .object({
        sinais: signalsSectionSchema.optional(),
        classes: classesSectionSchema.optional(),
        recompra: repurchaseSectionSchema.optional(),
        confirmar: z.boolean().optional(),
    })
    .refine((value) => value.sinais || value.classes || value.recompra, { message: "Nada para salvar" })
export type SettingsPatch = z.infer<typeof settingsPatchSchema>

export const toggleSchema = z.object({ ativo: z.boolean() })

/** Prévia: a configuração em edição (nada é gravado). */
export const previewSchema = z.object({
    janelaMeses: janelaSchema,
    pesos: weightsSchema,
    variedadeBase: varietyBaseSchema.default("familias"),
    classes: z.array(classSchema).min(1).max(CLASSES_MAX),
    recompra: repurchaseSectionSchema,
})
export type PreviewInput = z.infer<typeof previewSchema>

const JUSTIFICATION_MAX = 200

export const affinityInputSchema = z
    .object({
        produtoA: objectId,
        produtoB: objectId,
        justificativa: z.string().trim().min(3, "Escreva uma justificativa curta").max(JUSTIFICATION_MAX, `Até ${JUSTIFICATION_MAX} caracteres`),
    })
    .refine((value) => value.produtoA !== value.produtoB, { message: "Escolha dois produtos diferentes", path: ["produtoB"] })
export type AffinityInput = z.infer<typeof affinityInputSchema>

export const affinityPatchSchema = z.object({ ativo: z.boolean() })

/** Filtros do Classificador no segmento da campanha (só valem com o Classificador ligado). */
export const classificadorSegmentSchema = z.object({
    classes: z.array(z.string().trim().min(1).max(40)).max(10).optional(),
    recompra: z.array(z.enum(REPURCHASE_STATUSES)).optional(),
    indicados: z.object({ motivos: z.array(z.enum(INDICATION_REASONS)).min(1, "Escolha ao menos um motivo") }).nullable().optional(),
})
export type ClassificadorSegment = z.infer<typeof classificadorSegmentSchema>

/** Filtros de Oportunidades (na URL). */
export const opportunitiesQuerySchema = z.object({
    classe: z.array(z.string().trim().min(1).max(40)).max(10).optional(),
    recompra: z.array(z.enum(["momento", "atrasado"])).optional(),
    filial: z.array(objectId).max(100).optional(),
    vendedor: z.array(objectId).max(100).optional(),
    offset: z.coerce.number().int().min(0).max(100_000).default(0),
    limit: z.coerce.number().int().min(1).max(200).default(50),
})
export type OpportunitiesQuery = z.infer<typeof opportunitiesQuerySchema>

/** Filtros do Resultado das indicações (na URL). Sem período, valem os últimos 90 dias. */
export const resultsQuerySchema = z.object({
    de: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida").optional(),
    ate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida").optional(),
    campanha: z.array(objectId).max(50).optional(),
    motivo: z.array(z.enum(INDICATION_REASONS)).optional(),
    classe: z.array(z.string().trim().min(1).max(40)).max(10).optional(),
})
export type ResultsQuery = z.infer<typeof resultsQuerySchema>
