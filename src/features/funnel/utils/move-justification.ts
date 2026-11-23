import type { LeadStage } from "../constants"
import { DEFAULT_FUNNEL_BOARD, LOST_STAGE, OPT_OUT_STAGE, columnOf, isProgressColumn, stageIndex, type FunnelBoardDto } from "../board"

/**
 * Movimento manual que foge da categorização automática do funil exige justificativa
 * (issue #6), a partir do quadro da empresa (ZC-29). Espelha o que a automação faria:
 *
 *   - entrada → coluna da resposta: automático quando o cliente responde (`respondeu`);
 *   - → coluna da primeira cotação: automático com a primeira cotação (`temCotacaoAberta`);
 *   - voltar no kanban e reabrir (sair da Venda ou de Perdido): a automação nunca faz;
 *   - entrar em coluna com "Exige justificativa para entrar".
 *
 * Fora daqui: Venda (exige cotação), Perdido (exige motivo), Opt-out (fluxo próprio) e reordenar na
 * mesma coluna. Quem tem `funnel.move_unjustified` é dispensado (checado fora).
 */

export interface JustificationInput {
    from: LeadStage
    to: LeadStage
    respondeu: boolean
    temCotacaoAberta: boolean
}

export function justificationRequired({ from, to, respondeu, temCotacaoAberta }: JustificationInput, board: FunnelBoardDto = DEFAULT_FUNNEL_BOARD): boolean {
    if (from === to) return false
    if (to === LOST_STAGE || to === OPT_OUT_STAGE || columnOf(board, to)?.tipo === "venda") return false
    if (from === LOST_STAGE || columnOf(board, from)?.tipo === "venda") return true
    if (!isProgressColumn(board, from) || !isProgressColumn(board, to)) return false
    if (stageIndex(board, to) < stageIndex(board, from)) return true
    if (columnOf(board, to)?.exigeJustificativa) return true
    if (to === board.automacoes.resposta) return !respondeu
    if (to === board.automacoes.primeiraCotacao) return !temCotacaoAberta
    return false
}
