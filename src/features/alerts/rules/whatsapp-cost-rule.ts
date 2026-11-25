import { formatDayMonth } from "@/features/company-plan/utils/format"
import { parseCostAlertConfig, type WhatsAppCostAlertConfig } from "@/features/whatsapp/costs/alert-config"
import { formatBrl } from "@/features/whatsapp/costs/constants"
import { loadSpendBasis, type SpendBasis } from "@/features/whatsapp/costs/spend-status"
import { spendPercent } from "@/features/whatsapp/costs/spend-level"
import type { AlertOccurrence, AlertRule } from "./types"

/**
 * Custo do WhatsApp perto do limite (ZC-45). Uma ocorrência por ciclo (mês do plano), escopo (empresa ou número) e
 * faixa (aviso → Atenção; crítico → Agir agora): subir de faixa fecha a de aviso e abre a crítica; virar o ciclo ou
 * voltar para baixo do aviso fecha sozinho. Percentual pela mesma regra das barras e do bloqueio (`spendPercent`).
 * Sem responsável e sem filial: aparece na visão Equipe para quem vê os custos (R6).
 */

const ORIGIN_LABEL = { plano: "do plano", empresa: "da empresa", numero: "do número" } as const

type LimitOrigin = keyof typeof ORIGIN_LABEL

function pickLimit(config: WhatsAppCostAlertConfig, values: Partial<Record<LimitOrigin, number | null>>): { valor: number; origem: LimitOrigin } | null {
    if (config.limite !== "menor") {
        const valor = values[config.limite]
        return valor === null || valor === undefined ? null : { valor, origem: config.limite }
    }
    return (
        (Object.entries(values) as Array<[LimitOrigin, number | null | undefined]>)
            .flatMap(([origem, valor]) => (valor === null || valor === undefined ? [] : [{ valor, origem }]))
            .sort((a, b) => a.valor - b.valor)[0] ?? null
    )
}

interface ScopeInput {
    basis: SpendBasis
    config: WhatsAppCostAlertConfig
    companyId: string
    numeroId: string | null
    consumoMicros: number
    limit: { valor: number; origem: LimitOrigin } | null
}

export interface CostReading {
    percent: number
    faixa: "aviso" | "critico"
    occurrence: AlertOccurrence
}

function readingOf({ basis, config, companyId, numeroId, consumoMicros, limit }: ScopeInput): CostReading | null {
    if (!limit) return null
    const percent = spendPercent(consumoMicros, limit.valor) ?? 0
    const faixa = percent >= config.percentualCritico ? "critico" : percent >= config.percentualAviso ? "aviso" : null
    if (!faixa) return null
    const titulo = numeroId ? basis.titles.get(numeroId) ?? "Número removido" : null
    const consumo = Math.floor(consumoMicros / 10_000) / 100
    const atingido = percent >= 100
    const ciclo = `${formatDayMonth(basis.ciclo.inicio)} a ${formatDayMonth(basis.ciclo.fim)}`
    const occurrence: AlertOccurrence = {
        chave: `${basis.ciclo.inicio.toISOString()}:${numeroId ?? "empresa"}:${faixa}`,
        responsavelId: null,
        filialId: null,
        ref: { tipo: "whatsapp_costs", id: numeroId ?? companyId, clientId: null, leadId: null },
        titulo: `${atingido ? "Limite mensal de gasto com WhatsApp atingido" : `Gasto com WhatsApp em ${percent}% do limite mensal`}${titulo ? ` · ${titulo}` : ""}`,
        porque: `${titulo ? `Número ${titulo}: ` : "Empresa: "}consumo estimado de ${formatBrl(consumo)} de ${formatBrl(limit.valor)} (${percent}%), pelo limite ${ORIGIN_LABEL[limit.origem]}, no mês do plano (${ciclo}).`,
        problemaDesde: basis.ciclo.inicio,
        faixa: faixa === "critico" ? "agir_agora" : "atencao",
    }
    return { percent, faixa, occurrence }
}

/** Leituras acima do aviso (alerta e faixa do topo), a partir da base já carregada. */
export function costReadings(basis: SpendBasis, rawConfig: unknown, companyId: string): CostReading[] {
    const config = parseCostAlertConfig(rawConfig)
    const out: CostReading[] = []
    const { planLimit, settings } = basis
    if (config.escopo.empresa) {
        const reading = readingOf({ basis, config, companyId, numeroId: null, consumoMicros: basis.totalMicros, limit: pickLimit(config, { plano: planLimit, empresa: settings.empresa.limite }) })
        if (reading) out.push(reading)
    }
    const ids = config.escopo.numeros === "todos" ? [...basis.titles.keys()] : config.escopo.numeros.filter((id) => basis.titles.has(id))
    for (const numeroId of ids) {
        const own = settings.numeros.find((item) => item.whatsappNumberId === numeroId)?.limite ?? null
        const reading = readingOf({
            basis,
            config,
            companyId,
            numeroId,
            consumoMicros: basis.porNumero[numeroId] ?? 0,
            limit: pickLimit(config, { plano: planLimit, empresa: settings.empresa.limite, numero: own }),
        })
        if (reading) out.push(reading)
    }
    return out
}

/** Ocorrências do alerta (exportado para teste). */
export function costOccurrences(basis: SpendBasis, rawConfig: unknown, companyId: string): AlertOccurrence[] {
    return costReadings(basis, rawConfig, companyId).map((reading) => reading.occurrence)
}

export const whatsappCostAlerts: AlertRule = async ({ companyId, now, config }) => costOccurrences(await loadSpendBasis(companyId, now), config, companyId)
