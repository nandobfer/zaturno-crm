import { tool } from "ai"
import { askJevSystemOne } from "./jev"
import { consultarJevInputSchema, describeJevAnswer, JEV_TOOL_NAME, jevToolResult, toJevQuestion, type ConsultarJevInput } from "./jev-decisions"
import { AiProviderError } from "./errors"

/**
 * Ferramenta `consultar_jev` (Vercel AI SDK) — SOMENTE servidor, genérica para qualquer agente.
 * O modelo formula a pergunta; o ESTADO avaliado é montado pelo CRM (lista positiva do agente), então
 * nenhum dado fora do contexto do agente chega ao JEV. Três faixas (`JEV_TOOL_THRESHOLDS`): resposta
 * segura é vinculante; incerta devolve `{ incerto }` e o agente decide sozinho. Falha do JEV não
 * lança: devolve `{ erro }`. Ainda sem uso (o Agente Vendedor consulta o JEV por código, nos
 * pontos fixos do turno) — pronta para o próximo agente.
 */

export interface JevDecisionRecord {
    pergunta: string
    resultado: string
    ok: boolean
}

export interface JevDecisionToolOptions {
    model: string
    /** Estado avaliado pelo JEV (texto ou JSON), montado por quem cria a ferramenta. */
    state: unknown
    usage: { feature: string; companyId?: string | null }
    timeoutMs?: number
    onDecision?: (record: JevDecisionRecord) => void
}

export const JEV_TOOL_DESCRIPTION =
    "Consulta o JEV, modelo de decisão estruturada, sobre a conversa atual. Use para decisões objetivas sobre a conversa. Decisão segura (`vinculante: true`) deve ser seguida; com `incerto` ou `erro`, decida você mesmo."

const QUESTION_ID = "decisao"

export async function runJevDecision(options: JevDecisionToolOptions, input: ConsultarJevInput, signal?: AbortSignal) {
    const question = toJevQuestion(input)
    if (!question) {
        const erro = "Informe ao menos duas opções para escolha ou nota"
        options.onDecision?.({ pergunta: input.pergunta, resultado: erro, ok: false })
        return { erro }
    }
    try {
        const response = await askJevSystemOne({ model: options.model, state: options.state, questions: { [QUESTION_ID]: question }, usage: options.usage, timeoutMs: options.timeoutMs, signal })
        const answer = response.answers[QUESTION_ID]
        if (!answer) throw new AiProviderError("O JEV não respondeu a pergunta")
        options.onDecision?.({ pergunta: input.pergunta, resultado: describeJevAnswer(answer), ok: true })
        return jevToolResult(answer)
    } catch (error) {
        const message = error instanceof AiProviderError ? error.message : "Falha ao consultar o JEV"
        options.onDecision?.({ pergunta: input.pergunta, resultado: `JEV indisponível: ${message}`, ok: false })
        return { erro: "JEV indisponível: decida você mesmo" }
    }
}

/** `{ [JEV_TOOL_NAME]: createJevDecisionTool(...) }` no conjunto de ferramentas do agente. */
export function createJevDecisionTool(options: JevDecisionToolOptions) {
    return tool({
        description: JEV_TOOL_DESCRIPTION,
        inputSchema: consultarJevInputSchema,
        execute: (input, { abortSignal }) => runJevDecision(options, input, abortSignal),
    })
}

export { JEV_TOOL_NAME }
