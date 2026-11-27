import type { RobotCheckSource } from "@/features/ai/constants"
import { ROBOT_CHECK_RECORD, ROBOT_REASON_LABELS, type RobotReason } from "../constants"
import { isJudgeableText, robotSignal, type RobotSignalInput } from "../utils/robot-signals"
import type { RobotCheckRequest } from "../utils/jev-robot"
import type { ToolRecord } from "./types"

/**
 * Checagem de robô de uma mensagem recebida (ZC-69), a MESMA no atendimento real e no Simulador. Ordem: sinais do CRM
 * (sempre) → pergunta "é robô?" ao verificador da integração (com "Confirmar com a IA" ligada e mensagem de texto) →
 * veredito. Só "sim" seguro ignora; "não", "incerto", falha, limite ou fora do ar seguem o fluxo normal (o agente
 * responde), com o motivo registrado. Roda antes de abrir o atendimento (D1, dono em 27/11/2026): o modelo do agente
 * nem é chamado para a mensagem ignorada, então não tem como reverter a decisão.
 */

export type RobotAiAnswer = "sim" | "nao" | "incerto"

export type RobotPortResult = { ok: true; resposta: RobotAiAnswer; valor: number | null; modelo: string | null } | { ok: false; error: string }

/** Verificador "é robô?" da integração (SOMENTE servidor). Nunca lança. */
export interface RobotCheckPort {
    fonte: RobotCheckSource
    check(request: RobotCheckRequest): Promise<RobotPortResult>
}

export interface RobotAiResult {
    fonte: RobotCheckSource
    modelo: string | null
    resposta: RobotAiAnswer | "indisponivel"
    valor: number | null
    falha: string | null
}

export interface RobotVerdict {
    ignorada: boolean
    motivo: RobotReason | null
    /** Resposta do verificador (null = a IA não foi consultada). */
    ia: RobotAiResult | null
}

export interface RobotCheckInput extends RobotSignalInput {
    historico: RobotCheckRequest["historico"]
    ultimaMensagemAgente: string | null
}

const NOT_ROBOT: RobotVerdict = { ignorada: false, motivo: null, ia: null }

/** A IA vai ser consultada? (para marcar a mensagem como "em avaliação" antes da chamada). */
export function needsRobotAi(input: RobotSignalInput, options: { confirmarIa: boolean; port: RobotCheckPort | null }): boolean {
    return options.confirmarIa && options.port !== null && robotSignal(input) === null && isJudgeableText(input)
}

export async function checkRobotMessage(input: RobotCheckInput, options: { confirmarIa: boolean; port: RobotCheckPort | null }): Promise<RobotVerdict> {
    const signal = robotSignal(input)
    if (signal) return { ignorada: true, motivo: signal, ia: null }
    if (!needsRobotAi(input, options)) return NOT_ROBOT
    const port = options.port!
    const result = await port
        .check({ texto: input.texto!, historico: input.historico, ultimaMensagemAgente: input.ultimaMensagemAgente })
        .catch((error: unknown): RobotPortResult => ({ ok: false, error: error instanceof Error ? error.message : "Falha ao consultar a IA" }))
    if (!result.ok) return { ignorada: false, motivo: null, ia: { fonte: port.fonte, modelo: null, resposta: "indisponivel", valor: null, falha: result.error } }
    const ia: RobotAiResult = { fonte: port.fonte, modelo: result.modelo, resposta: result.resposta, valor: result.valor, falha: null }
    return result.resposta === "sim" ? { ignorada: true, motivo: "ia", ia } : { ignorada: false, motivo: null, ia }
}

const ANSWER_LABELS: Record<RobotAiResult["resposta"], string> = { sim: "robô", nao: "não é robô", incerto: "incerto", indisponivel: "indisponível" }

/** Uma linha do que foi decidido (rastro do atendimento e do Simulador). */
export function describeRobotVerdict(verdict: RobotVerdict): string {
    const ia = verdict.ia ? `IA: ${ANSWER_LABELS[verdict.ia.resposta]}${verdict.ia.valor !== null ? ` ${Math.round(verdict.ia.valor * 100)}%` : ""}` : null
    if (verdict.ignorada) return [`Não respondeu: remetente automático (${ROBOT_REASON_LABELS[verdict.motivo!]})`, ia].filter(Boolean).join(" · ")
    return `${ia ?? "Sem sinal de robô"} — respondeu`
}

export function robotToolRecord(verdict: RobotVerdict, em = new Date()): ToolRecord {
    return { ferramenta: ROBOT_CHECK_RECORD, entrada: "mensagem do cliente", resultado: describeRobotVerdict(verdict), em: em.toISOString() }
}
