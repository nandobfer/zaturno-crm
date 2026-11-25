import { usagePercent } from "@/features/company-plan/utils/usage-level"
import { spendActionRank, type SendOrigin, type SpendAction } from "./constants"
import type { SpendLevel, SpendLimitStateDto } from "./types"

/**
 * Regra ÚNICA de percentual, faixa, limite atingido e ação efetiva dos limites de gasto (ZC-45). Módulo PURO.
 *
 * - Percentual: `usagePercent` em centavos inteiros (para baixo; 100% só quando consumo ≥ limite — o mesmo ponto do
 *   bloqueio). Limites são de centavos inteiros, então comparar em centavos ou em micro-reais dá o mesmo resultado.
 * - Total da empresa: vale o menor entre empresa e plano. Número: vale o menor entre número, empresa e plano.
 * - Ação efetiva: a mais rígida entre os limites atingidos; o do plano é sempre "Bloquear todos os envios" (R3).
 */

export interface LimitStateInput {
    escopo: "empresa" | "numero"
    /** Consumo do escopo (empresa: total; número: o do número), em micro-reais. */
    consumoMicros: number
    companyTotalMicros: number
    plano: number | null
    empresa: number | null
    numero: number | null
    aoAtingirEmpresa: SpendAction
    aoAtingirNumero: SpendAction
    limiares: { aviso: number; critico: number }
}

const cents = (micros: number) => Math.floor(micros / 10_000)
const centsOf = (reais: number) => Math.round(reais * 100)
const reached = (micros: number, limite: number | null) => limite !== null && cents(micros) >= centsOf(limite)

/** Percentual do consumo sobre um limite em reais (`null` sem limite), pela regra do plano. */
export function spendPercent(consumoMicros: number, limite: number | null): number | null {
    return limite === null ? null : usagePercent(cents(consumoMicros), centsOf(limite))
}

export function spendLevel(percent: number | null, atingido: boolean, limiares: { aviso: number; critico: number }): SpendLevel {
    if (atingido) return "atingido"
    if (percent === null) return "ok"
    if (percent >= limiares.critico) return "critico"
    if (percent >= limiares.aviso) return "atencao"
    return "ok"
}

function minLimit(values: Array<{ valor: number | null; origem: "plano" | "empresa" | "numero" }>) {
    return values.filter((item): item is { valor: number; origem: "plano" | "empresa" | "numero" } => item.valor !== null).sort((a, b) => a.valor - b.valor)[0] ?? null
}

/** Ação que vale agora no escopo: a mais rígida entre os limites atingidos (nenhum = "Só avisar"). */
export function effectiveAction(input: Omit<LimitStateInput, "limiares">): SpendAction {
    const actions: SpendAction[] = ["so_avisar"]
    if (reached(input.companyTotalMicros, input.plano)) actions.push("bloquear_todos")
    if (reached(input.companyTotalMicros, input.empresa)) actions.push(input.aoAtingirEmpresa)
    if (input.escopo === "numero" && reached(input.consumoMicros, input.numero)) actions.push(input.aoAtingirNumero)
    return actions.sort((a, b) => spendActionRank(b) - spendActionRank(a))[0]!
}

export function computeLimitState(input: LimitStateInput): Omit<SpendLimitStateDto, "numeroId" | "numeroTitulo"> {
    const candidates = [
        { valor: input.plano, origem: "plano" as const },
        { valor: input.empresa, origem: "empresa" as const },
        ...(input.escopo === "numero" ? [{ valor: input.numero, origem: "numero" as const }] : []),
    ]
    const vigente = minLimit(candidates)
    // Número: a barra mostra o consumo do número sobre o limite próprio; empresa: o total sobre o menor limite.
    const base = input.escopo === "numero" ? input.numero : (vigente?.valor ?? null)
    const atingido = input.escopo === "numero"
        ? reached(input.consumoMicros, input.numero) || reached(input.companyTotalMicros, input.empresa) || reached(input.companyTotalMicros, input.plano)
        : reached(input.consumoMicros, base)
    const percent = spendPercent(input.consumoMicros, base)
    const excedido = base === null ? 0 : Math.max(0, cents(input.consumoMicros) - centsOf(base)) / 100
    return {
        escopo: input.escopo,
        consumo: cents(input.consumoMicros) / 100,
        limites: { plano: input.plano, empresa: input.empresa, numero: input.escopo === "numero" ? input.numero : null },
        vigente,
        percent,
        nivel: spendLevel(percent, atingido, input.limiares),
        atingido,
        excedido,
        aoAtingir: input.escopo === "numero" ? input.aoAtingirNumero : input.aoAtingirEmpresa,
        acaoEfetiva: effectiveAction(input),
    }
}

export type PayloadKind = "template" | "reaction" | "other"

/** A ação bloqueia este envio? Reação nunca é bloqueada (R1). */
export function blocksSend(action: SpendAction, origem: SendOrigin, payload: PayloadKind): boolean {
    if (payload === "reaction") return false
    switch (action) {
        case "pausar_campanhas":
            return origem === "campanha"
        case "bloquear_templates":
            return origem === "campanha" || origem === "automatico" || payload === "template"
        case "bloquear_todos":
            return true
        default:
            return false
    }
}

