import { IMPORTANCE_LEVELS, type ImportanceLevel } from "@/features/client-importance/constants"
import { returnBadgeLabel } from "@/features/portfolios/utils/return-rule"
import { visitCycleLabel } from "@/features/visits/utils/visit-cycle"
import { WHO_TO_SERVE_REASONS, type WhoToServeReasonType } from "../constants"
import type { WhoToServeReason } from "../types"

/**
 * "Quem atender hoje" (issue #90), puro: os motivos de cada cliente e a ordem da lista. Usado pela tela e
 * pelo resumo matinal.
 */

export interface ReasonFacts {
    tarefaAtrasada: boolean
    /** Ciclo de visita vencido (issue #51; só com Visitas ligado): dias além do prazo ou `null` = nunca visitado. */
    visitaVencida?: { dias: number | null } | null
    /** Situação de compra "Em risco" (regra da filial ou da empresa). */
    emRisco: boolean
    /** "Volta ao Bolsão em {n} dias" (só dentro da janela de aviso da Devolução ao Bolsão). */
    voltaAoBolsaoEm: number | null
    /** Recompra do Agente Classificador = "Momento de recompra" (só com ele ligado). */
    momentoRecompra: boolean
    /** Indicado pelo Agente Classificador numa campanha em andamento (só com ele ligado). */
    indicadoClassificador: boolean
}

export function whoToServeReasons(facts: ReasonFacts): WhoToServeReason[] {
    const reasons: WhoToServeReason[] = []
    if (facts.tarefaAtrasada) reasons.push({ tipo: "tarefa_atrasada" })
    if (facts.visitaVencida) reasons.push(facts.visitaVencida.dias === null ? { tipo: "visita_vencida" } : { tipo: "visita_vencida", dias: facts.visitaVencida.dias })
    if (facts.emRisco) reasons.push({ tipo: "em_risco" })
    if (facts.voltaAoBolsaoEm !== null) reasons.push({ tipo: "volta_ao_bolsao", dias: facts.voltaAoBolsaoEm })
    if (facts.momentoRecompra) reasons.push({ tipo: "momento_recompra" })
    if (facts.indicadoClassificador) reasons.push({ tipo: "indicado_classificador" })
    return reasons
}

const REASON_LABEL: Record<WhoToServeReasonType, string> = {
    tarefa_atrasada: "Tarefa atrasada",
    visita_vencida: "Visita vencida",
    em_risco: "Em risco",
    volta_ao_bolsao: "Volta ao Bolsão",
    momento_recompra: "Momento de recompra",
    indicado_classificador: "Indicado pelo Classificador",
}

export function reasonLabel(reason: WhoToServeReason): string {
    if (reason.tipo === "volta_ao_bolsao") return returnBadgeLabel(reason.dias ?? 0)
    if (reason.tipo === "visita_vencida") return visitCycleLabel({ vencida: true, nunca: reason.dias === undefined, vencidaHaDias: reason.dias ?? null }) ?? REASON_LABEL.visita_vencida
    return REASON_LABEL[reason.tipo]
}

export interface RankedClient {
    razaoSocial: string
    motivos: readonly WhoToServeReason[]
    importancia: { nivel: ImportanceLevel }
    ultimaCompraEm: string | null
}

const reasonRank = (reasons: readonly WhoToServeReason[]) => Math.min(...reasons.map((reason) => WHO_TO_SERVE_REASONS.indexOf(reason.tipo)), WHO_TO_SERVE_REASONS.length)
const importanceRank = (nivel: ImportanceLevel) => IMPORTANCE_LEVELS.indexOf(nivel)

/**
 * Ordem: quem tem mais motivos; depois o motivo mais forte (tarefa atrasada → Visita vencida → Em risco → Volta ao Bolsão →
 * Recompra → Indicado); depois a importância (Alta → Sem compra) e a compra mais antiga (sem compra no fim).
 */
export function compareWhoToServe(a: RankedClient, b: RankedClient): number {
    return (
        b.motivos.length - a.motivos.length ||
        reasonRank(a.motivos) - reasonRank(b.motivos) ||
        importanceRank(a.importancia.nivel) - importanceRank(b.importancia.nivel) ||
        (a.ultimaCompraEm ?? "9999").localeCompare(b.ultimaCompraEm ?? "9999") ||
        a.razaoSocial.localeCompare(b.razaoSocial, "pt-BR")
    )
}
