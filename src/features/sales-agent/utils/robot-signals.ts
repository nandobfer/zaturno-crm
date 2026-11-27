import type { RobotReason } from "../constants"

/**
 * Sinais do CRM de que a mensagem recebida veio de um robô determinístico (ZC-69, módulo PURO): menu automático,
 * resposta automática ou chatbot de fluxo fixo de outra empresa. Valem sempre (com ou sem IA), avaliados antes de abrir
 * o atendimento. Conversar com outra IA não é bloqueado: só o texto típico de automação conta.
 */

/** Tipo da mensagem como gravado no CRM (`Message.tipo`). */
export interface RobotSignalMessage {
    tipo: string
    texto: string | null
}

export interface RobotSignalInput extends RobotSignalMessage {
    /** Mensagem de entrada imediatamente anterior da conversa (null = nenhuma). */
    anterior: RobotSignalMessage | null
    /** Houve resposta (agente ou pessoa) entre a anterior e esta? */
    respostaEntre: boolean
}

/**
 * D2 (dono em 27/11/2026): a repetição só conta sem resposta entre as duas ou com texto de 20+ caracteres — um "sim"
 * curto respondido a duas perguntas diferentes continua sendo atendido.
 */
export const REPEATED_MIN_LENGTH = 20

/** Só mensagens de texto escritas pelo remetente passam pelos sinais de texto e pela IA (toque em botão nosso não). */
export const isJudgeableText = (message: RobotSignalMessage): boolean => message.tipo === "text" && Boolean(message.texto?.trim())

export function normalizeRobotText(text: string): string {
    return text
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/\s+/g, " ")
        .trim()
}

/** Expressões típicas de menu automático; uma lista numerada sozinha não basta. */
const MENU_PATTERNS: readonly RegExp[] = [
    /\bdigite (o )?(numero|\d)/,
    /\b(escolha|selecione) uma (das )?opc(ao|oes)\b/,
    /\bresponda com o numero\b/,
    /\bopcao invalida\b/,
    /\bpara falar com (um |uma |o |a )?(atendente|pessoa|humano)/,
    /\b(atendimento|mensagem|resposta) automatic[ao]\b/,
]

export function looksLikeMenu(text: string): boolean {
    const normalized = normalizeRobotText(text)
    return MENU_PATTERNS.some((pattern) => pattern.test(normalized))
}

export function isRepeated(input: RobotSignalInput): boolean {
    if (!input.anterior || !isJudgeableText(input) || !isJudgeableText(input.anterior)) return false
    const current = normalizeRobotText(input.texto!)
    if (current !== normalizeRobotText(input.anterior.texto!)) return false
    return !input.respostaEntre || current.length >= REPEATED_MIN_LENGTH
}

/** O primeiro sinal do CRM, na ordem: não suportado, repetida, menu. `null` = nenhum. */
export function robotSignal(input: RobotSignalInput): Exclude<RobotReason, "ia"> | null {
    if (input.tipo === "unsupported") return "nao_suportada"
    if (!isJudgeableText(input)) return null
    if (isRepeated(input)) return "repetida"
    if (looksLikeMenu(input.texto!)) return "menu"
    return null
}
