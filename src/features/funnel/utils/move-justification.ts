import type { LeadStage } from "../constants"

/**
 * Movimento manual que foge da categorização automática do funil exige justificativa
 * (issue #6). Espelha o que a automação faria:
 *
 *   - Prospecção → Lead: automático quando o cliente responde (`respondeu`);
 *   - Prospecção/Lead → Venda quente: automático com a primeira cotação (`temCotacaoAberta`);
 *   - voltar etapa e reabrir (sair de Convertido ou Perdido): a automação nunca faz.
 *
 * Fora daqui: Convertido (exige cotação), Perdido (exige motivo), Opt-out (fluxo próprio) e
 * reordenar na mesma coluna. Quem tem `funnel.move_unjustified` é dispensado (checado fora).
 */

const PRE_SALE_ORDER: Partial<Record<LeadStage, number>> = { prospeccao: 0, lead: 1, venda_quente: 2 }

export interface JustificationInput {
    from: LeadStage
    to: LeadStage
    respondeu: boolean
    temCotacaoAberta: boolean
}

export function justificationRequired({ from, to, respondeu, temCotacaoAberta }: JustificationInput): boolean {
    if (from === to) return false
    if (to === "perdido" || to === "opt_out" || to === "convertido") return false
    if (from === "convertido" || from === "perdido") return true
    const fromIndex = PRE_SALE_ORDER[from]
    const toIndex = PRE_SALE_ORDER[to]
    if (fromIndex === undefined || toIndex === undefined) return false
    if (toIndex < fromIndex) return true
    if (to === "lead") return !respondeu
    return !temCotacaoAberta
}
