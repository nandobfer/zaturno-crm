import type { PermissionKey } from "@/lib/permissions/catalog"
import type { LeadEventPath, LeadStage } from "../constants"
import { DEFAULT_FUNNEL_BOARD, LOST_STAGE, OPT_OUT_STAGE, columnOf, isKanbanColumn, isOpenStage, labelOf, reopenStage, stageIndex, type FunnelBoardDto } from "../board"

/**
 * Transições permitidas do funil, validadas no servidor, a partir do quadro da empresa (ZC-29):
 *
 *   manual (arrastar/card/lote): livre entre as colunas do kanban, em qualquer direção (`funnel.move`);
 *     sair da Venda (`convertido`) é reabertura (`funnel.reopen`); chegar à Venda exige cotação aberta
 *     (checado em `moveLead`)
 *   automático: coluna de entrada ──resposta──► coluna da resposta; entrada|resposta ──1ª cotação──►
 *     coluna da primeira cotação (só avança na ordem do kanban, nunca converte; automação `null` =
 *     desligada); vincular e converter: entrada ──► resposta
 *   em andamento ──manual, com motivo──► perdido          qualquer ──opt-out──► opt_out
 *   perdido ──manual──► coluna da resposta (sem ela, a de entrada) (reabertura, auditada)
 *   arrastar para perdido/opt_out ─► recusado (fluxos próprios)
 */

export type MovePath = Extract<LeadEventPath, "arrastar" | "card" | "lote" | "automatico" | "vinculo">

export interface TransitionInput {
    from: LeadStage
    to: LeadStage
    path: MovePath
    motivoPerda?: string | null
}

export type TransitionResult =
    | { ok: true; eventType: "etapa" | "reabertura"; requires: PermissionKey | null }
    | { ok: false; code: string; message: string }

const refuse = (code: string, message: string): TransitionResult => ({ ok: false, code, message })

const forward = (board: FunnelBoardDto, from: LeadStage, to: LeadStage) => stageIndex(board, to) > stageIndex(board, from)

function checkAutomatic(from: LeadStage, to: LeadStage, path: "automatico" | "vinculo", board: FunnelBoardDto): TransitionResult {
    if (columnOf(board, to)?.tipo === "venda") return refuse("CONVERTED_MANUAL", `${labelOf(board, to)} é marcado apenas manualmente.`)
    const { entrada, resposta, primeiraCotacao } = board.automacoes
    if (resposta && from === entrada && to === resposta && forward(board, from, to)) return { ok: true, eventType: "etapa", requires: null }
    if (path === "automatico" && primeiraCotacao && to === primeiraCotacao && (from === entrada || from === resposta) && forward(board, from, to)) {
        return { ok: true, eventType: "etapa", requires: null }
    }
    return refuse("INVALID_TRANSITION", "Movimentação automática não permitida entre essas etapas.")
}

export function checkTransition({ from, to, path, motivoPerda }: TransitionInput, board: FunnelBoardDto = DEFAULT_FUNNEL_BOARD): TransitionResult {
    if (from === to) return { ok: true, eventType: "etapa", requires: null }
    if (from === OPT_OUT_STAGE) return refuse("OPT_OUT_LOCKED", "Cliente em opt-out não volta ao funil por movimentação.")

    if (to === OPT_OUT_STAGE) {
        if (path === "automatico") return { ok: true, eventType: "etapa", requires: null }
        return refuse("OPT_OUT_FLOW", `Registre o opt-out pelo atendimento; não é possível arrastar para ${labelOf(board, OPT_OUT_STAGE)}.`)
    }

    if (to === LOST_STAGE) {
        if (path === "arrastar") return refuse("LOST_FLOW", "Use \"Marcar como perdido\" no card para informar o motivo.")
        if (!isOpenStage(from)) return refuse("INVALID_TRANSITION", "Apenas leads em andamento podem ser marcados como perdidos.")
        if (!motivoPerda || !motivoPerda.trim()) return refuse("LOST_REASON_REQUIRED", "Informe o motivo da perda.")
        return { ok: true, eventType: "etapa", requires: "funnel.mark_lost" }
    }

    if (from === LOST_STAGE) {
        const target = reopenStage(board)
        if (to !== target) return refuse("INVALID_TRANSITION", `Leads perdidos são reabertos em ${labelOf(board, target)}.`)
        if (path !== "arrastar" && path !== "card" && path !== "lote") return refuse("INVALID_TRANSITION", "Reabertura é sempre manual.")
        return { ok: true, eventType: "reabertura", requires: "funnel.reopen" }
    }

    if (!isKanbanColumn(board, from) || !isKanbanColumn(board, to)) return refuse("INVALID_TRANSITION", "Movimentação não permitida entre essas etapas.")
    if (path === "automatico" || path === "vinculo") return checkAutomatic(from, to, path, board)

    // Manual (arrastar/card/lote): livre entre as colunas do quadro; sair da Venda é reabertura.
    if (columnOf(board, from)?.tipo === "venda") return { ok: true, eventType: "reabertura", requires: "funnel.reopen" }
    return { ok: true, eventType: "etapa", requires: "funnel.move" }
}
