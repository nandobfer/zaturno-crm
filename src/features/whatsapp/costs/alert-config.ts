import { z } from "zod"

/**
 * Configuração do alerta "Custo do WhatsApp perto do limite" (ZC-45). Módulo PURO: o mesmo schema na API, na aba
 * Configurações › Alertas, na ferramenta do MCP, nas barras da aba Custos e na faixa do topo.
 */

export const COST_ALERT_LIMITS = ["menor", "plano", "empresa", "numero"] as const
export type CostAlertLimit = (typeof COST_ALERT_LIMITS)[number]

export const COST_ALERT_LIMIT_LABELS: Record<CostAlertLimit, string> = {
    menor: "Menor limite (plano, empresa ou número)",
    plano: "Só o do plano",
    empresa: "Só o da empresa",
    numero: "Só o do número",
}

const OBJECT_ID = /^[0-9a-f]{24}$/i

export const whatsappCostAlertConfigSchema = z
    .object({
        percentualAviso: z.number({ error: "Informe o percentual" }).int("Use um número inteiro").min(50, "O mínimo é 50%").max(99, "O máximo é 99%"),
        percentualCritico: z.number({ error: "Informe o percentual" }).int("Use um número inteiro").min(51, "O mínimo é 51%").max(100, "O máximo é 100%"),
        limite: z.enum(COST_ALERT_LIMITS),
        escopo: z.object({
            empresa: z.boolean(),
            numeros: z.union([z.literal("todos"), z.array(z.string().regex(OBJECT_ID, "Número inválido")).max(50)]),
        }),
        faixaTopo: z.boolean(),
    })
    .refine((config) => config.percentualCritico > config.percentualAviso, { message: "O percentual crítico precisa ser maior que o de aviso", path: ["percentualCritico"] })
export type WhatsAppCostAlertConfig = z.infer<typeof whatsappCostAlertConfigSchema>

export const DEFAULT_COST_ALERT_CONFIG: WhatsAppCostAlertConfig = {
    percentualAviso: 80,
    percentualCritico: 100,
    limite: "menor",
    escopo: { empresa: true, numeros: "todos" },
    faixaTopo: true,
}

/** Configuração gravada (ou o padrão, quando ausente ou inválida). */
export function parseCostAlertConfig(raw: unknown): WhatsAppCostAlertConfig {
    const parsed = whatsappCostAlertConfigSchema.safeParse(raw)
    return parsed.success ? parsed.data : DEFAULT_COST_ALERT_CONFIG
}
