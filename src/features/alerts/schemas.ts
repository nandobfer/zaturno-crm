import { z } from "zod"
import { whatsappCostAlertConfigSchema } from "@/features/whatsapp/costs/alert-config"
import { ACTIVE_ALERT_TYPES, ALERT_SELECTION_MAX, ALERT_TABS, ALERT_TYPE_DEFS, ALERT_VIEWS, IGNORE_DETAIL_MAX, IGNORE_REASONS, type ActiveAlertType } from "./constants"

/** Ligado + prazo de um tipo, com os limites da issue ("Mínimo de N" / "Máximo de N"). */
function typeSettingSchema(tipo: ActiveAlertType) {
    const { min, max } = ALERT_TYPE_DEFS[tipo]
    return z.object({
        ligado: z.boolean(),
        prazo: z
            .number({ message: "Informe o prazo" })
            .int("Use um número inteiro")
            .min(min ?? 0, `Mínimo de ${min ?? 0}`)
            .max(max ?? 365, `Máximo de ${max ?? 365}`),
    })
}

type PrazoAlertType = Exclude<ActiveAlertType, "custo_whatsapp"|`marketing_${string}`>
const PRAZO_ALERT_TYPES = ACTIVE_ALERT_TYPES.filter((tipo): tipo is PrazoAlertType => tipo !== "custo_whatsapp"&&!tipo.startsWith("marketing_"))

/** Custo do WhatsApp (ZC-45): liga/desliga e a configuração própria (percentuais, limite, escopo, faixa). */
export const whatsappCostAlertSettingSchema = z.object({ ligado: z.boolean(), config: whatsappCostAlertConfigSchema })

/**
 * Configurações › Alertas (#166): mesmo schema no formulário e na API (`PUT /settings/alerts`). O custo do WhatsApp
 * (ZC-45) é opcional: ausente, mantém o que está gravado.
 */
export const alertSettingsInputSchema = z.object({
    tipos: z.object({
        ...(Object.fromEntries(PRAZO_ALERT_TYPES.map((tipo) => [tipo, typeSettingSchema(tipo)])) as { [K in PrazoAlertType]: ReturnType<typeof typeSettingSchema> }),
        marketing_falhas:typeSettingSchema('marketing_falhas').optional(),
        marketing_credencial:typeSettingSchema('marketing_credencial').optional(),
        marketing_queda:typeSettingSchema('marketing_queda').extend({volume:z.number().int().positive().optional()}).optional(),
        custo_whatsapp: whatsappCostAlertSettingSchema.optional(),
    }),
})
export type AlertSettingsInput = z.infer<typeof alertSettingsInputSchema>

const ignoreReasonFields = {
    motivo: z.enum(IGNORE_REASONS, { message: "Escolha o motivo" }),
    detalhe: z.string().trim().max(IGNORE_DETAIL_MAX, `Máximo de ${IGNORE_DETAIL_MAX} caracteres`).default(""),
}

const requireDetailForOther = (value: { motivo: string; detalhe: string }, ctx: z.RefinementCtx) => {
    if (value.motivo === "outro" && !value.detalhe) ctx.addIssue({ code: "custom", path: ["detalhe"], message: "Conte o motivo" })
}

const responsavelSchema = z.string().regex(/^([a-f0-9]{24}|sem)$/i, "Responsável inválido")

/** Ignorar alerta (um ou em lote): motivo obrigatório; "Outro" exige o detalhe. */
export const ignoreAlertSchema = z.object(ignoreReasonFields).superRefine(requireDetailForOther)
export type IgnoreAlertInput = z.input<typeof ignoreAlertSchema>
export type IgnoreAlertData = z.output<typeof ignoreAlertSchema>

/**
 * Ignorar em lote (#287), em um de dois modos, sempre com o motivo:
 * - os filtrados: os filtros da tela (o Tipo é obrigatório); o servidor refaz a busca com eles;
 * - os selecionados: `ids` marcados na lista (até 200); o servidor só ignora os abertos que a pessoa vê.
 */
export const bulkIgnoreAlertsSchema = z
    .object({
        visao: z.enum(ALERT_VIEWS),
        tipo: z.enum(ACTIVE_ALERT_TYPES, { message: "Escolha o tipo de alerta" }).optional(),
        responsavel: responsavelSchema.optional(),
        ids: z
            .array(z.string().regex(/^[a-f0-9]{24}$/i, "Alerta inválido"))
            .min(1, "Selecione ao menos um alerta")
            .max(ALERT_SELECTION_MAX, `Selecione até ${ALERT_SELECTION_MAX} alertas por vez`)
            .optional(),
        ...ignoreReasonFields,
    })
    .superRefine((value, ctx) => {
        if (!value.ids && !value.tipo) ctx.addIssue({ code: "custom", path: ["tipo"], message: "Escolha o tipo de alerta" })
        requireDetailForOther(value, ctx)
    })
export type BulkIgnoreAlertsInput = z.input<typeof bulkIgnoreAlertsSchema>
export type BulkIgnoreAlertsData = z.output<typeof bulkIgnoreAlertsSchema>

/** Filtros da tela e do sino (query string). */
export const alertListQuerySchema = z.object({
    aba: z.enum(ALERT_TABS).default("abertos"),
    visao: z.enum(ALERT_VIEWS).default("meus"),
    tipo: z.enum(ACTIVE_ALERT_TYPES).optional(),
    responsavel: responsavelSchema.optional(),
    /** Página da rolagem infinita (0 = primeira). */
    pagina: z.coerce.number().int().min(0).max(1000).default(0),
})
export type AlertListQuery = z.infer<typeof alertListQuerySchema>
