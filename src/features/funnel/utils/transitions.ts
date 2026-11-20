import type { PermissionKey } from "@/lib/permissions/catalog"
import type { LeadEventPath, LeadStage } from "../constants"

/**
 * Transições permitidas do funil (data-model §3), validadas no servidor:
 *
 *   (mensagem desconhecida | manual | importação) ─► prospeccao | lead | venda_quente
 *   manual (arrastar/card): livre entre prospeccao, lead, venda_quente e convertido, em qualquer
 *     direção (`funnel.move`); sair de convertido é reabertura (`funnel.reopen`); chegar a
 *     convertido exige cotação aberta (checado em `moveLead`)
 *   automático: prospeccao ──resposta──► lead; prospeccao|lead ──1ª cotação──► venda_quente
 *     (nunca volta etapa nem converte); vincular e converter: prospeccao ──► lead
 *   ativa ──manual, com motivo──► perdido          qualquer ──opt-out──► opt_out
 *   perdido ──manual──► lead (reabertura, auditada)
 *   arrastar para perdido/opt_out ─► recusado (fluxos próprios)
 *   lote (ações em lote da visão Lista): mesmas regras do card, aplicadas a cada lead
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

const PRE_SALE: readonly LeadStage[] = ["prospeccao", "lead", "venda_quente"]
const BOARD: readonly LeadStage[] = [...PRE_SALE, "convertido"]

function checkAutomatic(from: LeadStage, to: LeadStage, path: "automatico" | "vinculo"): TransitionResult {
    if (to === "convertido") return refuse("CONVERTED_MANUAL", "Convertido é marcado apenas manualmente.")
    if (from === "prospeccao" && to === "lead") return { ok: true, eventType: "etapa", requires: null }
    if (path === "automatico" && to === "venda_quente" && (from === "prospeccao" || from === "lead")) return { ok: true, eventType: "etapa", requires: null }
    return refuse("INVALID_TRANSITION", "Movimentação automática não permitida entre essas etapas.")
}

export function checkTransition({ from, to, path, motivoPerda }: TransitionInput): TransitionResult {
    if (from === to) return { ok: true, eventType: "etapa", requires: null }
    if (from === "opt_out") return refuse("OPT_OUT_LOCKED", "Cliente em opt-out não volta ao funil por movimentação.")

    if (to === "opt_out") {
        if (path === "automatico") return { ok: true, eventType: "etapa", requires: null }
        return refuse("OPT_OUT_FLOW", "Registre o opt-out pelo atendimento; não é possível arrastar para Opt-out.")
    }

    if (to === "perdido") {
        if (path === "arrastar") return refuse("LOST_FLOW", "Use \"Marcar como perdido\" no card para informar o motivo.")
        if (!PRE_SALE.includes(from)) return refuse("INVALID_TRANSITION", "Apenas leads em andamento podem ser marcados como perdidos.")
        if (!motivoPerda || !motivoPerda.trim()) return refuse("LOST_REASON_REQUIRED", "Informe o motivo da perda.")
        return { ok: true, eventType: "etapa", requires: "funnel.mark_lost" }
    }

    if (from === "perdido") {
        if (to !== "lead") return refuse("INVALID_TRANSITION", "Leads perdidos são reabertos em Lead.")
        if (path !== "arrastar" && path !== "card" && path !== "lote") return refuse("INVALID_TRANSITION", "Reabertura é sempre manual.")
        return { ok: true, eventType: "reabertura", requires: "funnel.reopen" }
    }

    if (!BOARD.includes(from) || !BOARD.includes(to)) return refuse("INVALID_TRANSITION", "Movimentação não permitida entre essas etapas.")
    if (path === "automatico" || path === "vinculo") return checkAutomatic(from, to, path)

    // Manual (arrastar/card/lote): livre entre as colunas do quadro; sair de Convertido é reabertura.
    if (from === "convertido") return { ok: true, eventType: "reabertura", requires: "funnel.reopen" }
    return { ok: true, eventType: "etapa", requires: "funnel.move" }
}
