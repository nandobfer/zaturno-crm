import { classifyNoul, type JevAnswer, type JevBand, type JevQuestion } from "@/lib/ai/jev-decisions"
import { JEV_THRESHOLDS } from "./jev-turn"

/**
 * Pergunta "é robô?" do Agente Atendente (ZC-69, módulo PURO): a mesma pergunta para o JEV (sim/não em três faixas) e
 * para os modelos de texto (JSON com "sim", "nao" ou "incerto"). A instrução vem da integração (padrão em inglês, D8);
 * os critérios, exemplos e a regra de saída são fixos aqui. Outra IA conversando NÃO é robô.
 */

export const ROBOT_QUESTION_ID = "remetente_robo"
export const ROBOT_HISTORY_LIMIT = 10
/**
 * Prazo TOTAL da pergunta "é robô?" (JEV ou modelo de texto, reservas incluídas): a checagem roda antes de a mensagem
 * aparecer para a equipe, então passa disso vale "indisponível (prazo esgotado)" e o agente atende como hoje.
 */
export const ROBOT_CHECK_DEADLINE_MS = 4000
/** Mensagem "avaliando" há mais que isso (processo reiniciado no meio da checagem) volta a entrar no turno. */
export const ROBOT_STALE_MS = 30_000
export const ROBOT_DEADLINE_ERROR = "Prazo da checagem de robô esgotado"

export const ROBOT_EXAMPLES = {
    robo: ["Digite 1 para Vendas, 2 para Financeiro", "Olá! Este é um atendimento automático. Escolha uma das opções abaixo", "Não entendi. Responda com o número da opção"],
    pessoa: ["oi, vocês têm pneu 295?", "Olá! Sou a assistente virtual da Transportes X. Pode me dizer a medida do pneu que vocês procuram?", "pode ser amanhã cedo"],
} as const

export interface RobotLine {
    autor: "cliente" | "agente" | "vendedor"
    texto: string
}

export interface RobotCheckRequest {
    texto: string
    historico: RobotLine[]
    ultimaMensagemAgente: string | null
}

export interface RobotState {
    conversa: { historico_recente: RobotLine[]; ultima_mensagem_agente: string | null; nova_mensagem: string }
}

/** Estado enxuto (só texto: sem perfil, ids nem mídia), como o do JEV do turno. */
export function buildRobotState(request: RobotCheckRequest): RobotState {
    return { conversa: { historico_recente: request.historico.slice(-ROBOT_HISTORY_LIMIT), ultima_mensagem_agente: request.ultimaMensagemAgente, nova_mensagem: request.texto.trim() } }
}

export function robotJevQuestion(instructions: string): JevQuestion {
    return {
        type: "noul",
        instructions,
        criteria: {
            true: { what: "An automatic menu, an auto-reply or a fixed-flow chatbot message, not written for this conversation", examples: [...ROBOT_EXAMPLES.robo] },
            false: { what: "A message written for this conversation, by a person or by another AI assistant", not_for: "Polite or formal text written by an AI that answers the conversation", examples: [...ROBOT_EXAMPLES.pessoa] },
        },
    }
}

export function parseRobotJevAnswer(answers: Record<string, JevAnswer>): { resposta: JevBand; valor: number | null } {
    const answer = answers[ROBOT_QUESTION_ID]
    if (answer?.type !== "noul") return { resposta: "incerto", valor: null }
    return { resposta: classifyNoul(answer.noul, JEV_THRESHOLDS.robo), valor: answer.noul }
}

/** Instrução completa dos modelos de texto: a da integração + exemplos + a regra fixa de saída. */
export function robotTextInstructions(instructions: string): string {
    return [
        instructions.trim(),
        `Bot examples: ${ROBOT_EXAMPLES.robo.map((text) => `"${text}"`).join("; ")}.`,
        `Not a bot (person or AI assistant): ${ROBOT_EXAMPLES.pessoa.map((text) => `"${text}"`).join("; ")}.`,
        'Answer ONLY with JSON: {"robo":"sim"} (bot), {"robo":"nao"} (not a bot) or {"robo":"incerto"} (not sure).',
    ].join("\n")
}

/** Saída do modelo de texto → faixa. Fora do formato vale "incerto". */
export function parseRobotTextOutput(text: string): JevBand {
    const match = text.match(/\{[^{}]*\}/)
    if (!match) return "incerto"
    try {
        const value = (JSON.parse(match[0]) as { robo?: unknown }).robo
        return value === "sim" || value === "nao" ? value : "incerto"
    } catch {
        return "incerto"
    }
}
