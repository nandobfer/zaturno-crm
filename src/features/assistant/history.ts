import { ASSISTANT_HISTORY_CHAR_BUDGET, ASSISTANT_HISTORY_CUT_RATIO, ASSISTANT_HISTORY_KEEP_TURNS, ASSISTANT_SUMMARY_GUARD, ASSISTANT_TITLE_GUARD, ASSISTANT_TOOL_EXECUTE, ASSISTANT_TOOL_SEARCH } from "./constants"

/**
 * Histórico enviado ao modelo (módulo PURO). Cada mensagem guardada carrega as mensagens da AI SDK do turno inteiro,
 * então o corte é sempre por mensagem gravada — nunca separa uma chamada do resultado.
 *
 * Corte em blocos (ZC-91, cache de prompt): o histórico só cresce no fim. Ao passar do orçamento, a janela volta para
 * cerca de metade dele, os resultados de ferramentas antigos viram um aviso curto e esse ponto de corte (com o resumo)
 * fica gravado na sessão até o orçamento encher de novo. Nada é reescrito no banco: a compactação é aplicada na
 * leitura, sempre igual para o mesmo corte.
 */

export interface StoredTurnMessages {
    seq: number
    role: "user" | "assistant"
    modelMessages: unknown[]
    /** Provedor que gerou a resposta (assistente), para a política de raciocínio dos turnos passados. */
    provider?: string | null
}

export interface HistoryCut {
    fromSeq: number
    compactBeforeSeq: number
    summary: string
    omitted: number
    at: Date
}

/** Resultado menor que isso fica inteiro mesmo antes do ponto de compactação (o aviso não economizaria nada). */
const COMPACT_MIN_CHARS = 300

export const compactedNotice = (name: string) => `resultado de ${name} omitido; consulte de novo se precisar`

type Part = { type?: unknown; toolCallId?: unknown; toolName?: unknown; input?: unknown; output?: unknown }

const partsOf = (message: unknown): Part[] => {
    const content = message && typeof message === "object" ? (message as { content?: unknown }).content : null
    return Array.isArray(content) ? (content as Part[]) : []
}

/** Nome da ferramenta REAL de cada chamada (na proxy, o `entrada.nome`), pelo id da chamada. */
function realToolNames(turns: readonly StoredTurnMessages[]): Map<string, string> {
    const names = new Map<string, string>()
    for (const turn of turns) {
        for (const message of turn.modelMessages) {
            for (const part of partsOf(message)) {
                if (part.type !== "tool-call" || typeof part.toolCallId !== "string") continue
                const proxied = part.toolName === ASSISTANT_TOOL_EXECUTE && part.input && typeof part.input === "object" ? (part.input as { nome?: unknown }).nome : null
                names.set(part.toolCallId, typeof proxied === "string" && proxied ? proxied : String(part.toolName ?? "ferramenta"))
            }
        }
    }
    return names
}

/**
 * Troca o conteúdo dos resultados de ferramentas das mensagens com `seq < compactBeforeSeq` por um aviso curto, mantendo
 * `toolCallId`/`toolName` (a chamada continua pareada com o resultado). Os resultados da busca de ferramentas ficam
 * inteiros (o esquema devolvido continua reaproveitável).
 */
export function compactToolResults(turns: readonly StoredTurnMessages[], compactBeforeSeq: number): StoredTurnMessages[] {
    if (!turns.some((turn) => turn.seq < compactBeforeSeq)) return [...turns]
    const names = realToolNames(turns)
    return turns.map((turn) => {
        if (turn.seq >= compactBeforeSeq) return turn
        let changed = false
        const modelMessages = turn.modelMessages.map((message) => {
            const parts = partsOf(message)
            if (!parts.some((part) => part.type === "tool-result")) return message
            const content = parts.map((part) => {
                if (part.type !== "tool-result" || part.toolName === ASSISTANT_TOOL_SEARCH) return part
                if ((JSON.stringify(part.output) ?? "").length < COMPACT_MIN_CHARS) return part
                changed = true
                const name = (typeof part.toolCallId === "string" ? names.get(part.toolCallId) : null) ?? String(part.toolName ?? "ferramenta")
                return { ...part, output: { type: "text", value: compactedNotice(name) } }
            })
            return { ...(message as object), content }
        })
        return changed ? { ...turn, modelMessages } : turn
    })
}

const sizeOf = (turn: StoredTurnMessages) => (JSON.stringify(turn.modelMessages) ?? "").length

function windowOf(turns: readonly StoredTurnMessages[], cut: Pick<HistoryCut, "fromSeq" | "compactBeforeSeq"> | null): StoredTurnMessages[] {
    const window = cut ? turns.filter((turn) => turn.seq >= cut.fromSeq) : [...turns]
    return cut ? compactToolResults(window, cut.compactBeforeSeq) : window
}

export interface HistoryCutOptions {
    budget?: number
    ratio?: number
    keepTurns?: number
    now?: Date
}

/**
 * Decide o corte do turno. Cabe no orçamento → o mesmo corte (`changed: false`). Passou → corte novo: compacta tudo antes
 * dos últimos `keepTurns` turnos e volta a janela para `ratio` do orçamento (os últimos turnos ficam sempre, mesmo que
 * passem disso). O resumo é uma cópia do resumo da conversa naquele momento.
 */
export function planHistoryCut(turns: readonly StoredTurnMessages[], cut: HistoryCut | null, summary: string, options: HistoryCutOptions = {}): { cut: HistoryCut | null; changed: boolean } {
    const budget = options.budget ?? ASSISTANT_HISTORY_CHAR_BUDGET
    const used = windowOf(turns, cut).reduce((total, turn) => total + sizeOf(turn), 0)
    if (used <= budget) return { cut, changed: false }
    const starts = turns.filter((turn) => turn.role === "user").map((turn) => turn.seq)
    const keepStart = starts.at(-(options.keepTurns ?? ASSISTANT_HISTORY_KEEP_TURNS)) ?? starts[0] ?? turns[0]?.seq ?? 0
    const compacted = compactToolResults(turns, keepStart)
    const target = budget * (options.ratio ?? ASSISTANT_HISTORY_CUT_RATIO)
    let fromSeq = keepStart
    let acc = compacted.filter((turn) => turn.seq >= keepStart).reduce((total, turn) => total + sizeOf(turn), 0)
    for (let index = compacted.findIndex((turn) => turn.seq >= keepStart) - 1; index >= 0; index--) {
        const turn = compacted[index]!
        // O corte só anda para a frente: o que já foi omitido não volta.
        if (cut && turn.seq < cut.fromSeq) break
        acc += sizeOf(turn)
        if (acc > target) break
        if (turn.role === "user") fromSeq = turn.seq
    }
    const omitted = turns.filter((turn) => turn.seq < fromSeq).length
    return { cut: { fromSeq, compactBeforeSeq: keepStart, summary: summary.trim(), omitted, at: options.now ?? new Date() }, changed: true }
}

/** Mensagens enviadas ao modelo para o corte dado: resumo (só com corte), janela compactada, começando pela pessoa. */
export function buildHistory(turns: readonly StoredTurnMessages[], cut: HistoryCut | null): unknown[] {
    const kept = windowOf(turns, cut)
    // O histórico precisa começar por uma mensagem do usuário.
    while (kept.length > 1 && kept[0]!.role !== "user") kept.shift()
    const messages = kept.flatMap((item) => item.modelMessages)
    if (cut && cut.omitted > 0 && cut.summary) {
        messages.unshift({ role: "user", content: `(Contexto: ${cut.omitted} mensagens antigas desta conversa foram omitidas. Resumo até aqui: ${cut.summary})` }, { role: "assistant", content: "Entendido." })
    }
    return messages
}

/**
 * Política de raciocínio dos turnos passados (ZC-91, cache de prompt): dentro do turno a AI SDK reenvia os blocos de
 * raciocínio nas etapas seguintes (no OpenAI compatível, como `reasoning_content`). Para o turno seguinte começar com o
 * mesmo prefixo da última etapa do anterior, o raciocínio de um turno passado é reenviado IGUAL quando a chamada vai
 * ao mesmo provedor que o gerou. Sai só na Anthropic (recusa o bloco assinado reenviado) e quando o provedor mudou
 * (raciocínio e assinatura de outro provedor não valem).
 */
export const replaysPastReasoning = (provider: string | null | undefined) => Boolean(provider) && provider !== "anthropic"

export function withReasoningPolicy(turns: readonly StoredTurnMessages[], provider: string | null | undefined): StoredTurnMessages[] {
    const keep = replaysPastReasoning(provider)
    return turns.map((turn) => (turn.role !== "assistant" || (keep && turn.provider === provider) ? turn : { ...turn, modelMessages: stripPastReasoning(turn.modelMessages) }))
}

/** Tira o raciocínio das mensagens (Anthropic e troca de provedor; ver `withReasoningPolicy`). */
export function stripPastReasoning(messages: readonly unknown[]): unknown[] {
    return messages.flatMap((message) => {
        if (!message || typeof message !== "object") return [message]
        const typed = message as { role?: string; content?: unknown }
        if (typed.role !== "assistant" || !Array.isArray(typed.content)) return [message]
        const content = typed.content.filter((part: unknown) => {
            const type = part && typeof part === "object" ? (part as { type?: unknown }).type : null
            return type !== "reasoning" && type !== "redacted-reasoning"
        })
        if (content.length === typed.content.length) return [message]
        return content.length ? [{ ...typed, content }] : []
    })
}

/**
 * Acrescenta o contexto do turno (data e hora; o guia nas sessões de guia) à última mensagem do usuário. Desde a ZC-91 é
 * aplicado na GRAVAÇÃO da mensagem da pessoa: ela chega igual ao modelo nos turnos seguintes (cache de prompt).
 */
export function withTurnContext(messages: readonly unknown[], context: string): unknown[] {
    const index = messages.findLastIndex((message) => !!message && typeof message === "object" && (message as { role?: unknown }).role === "user")
    if (index < 0) return [...messages]
    const message = messages[index] as { role: "user"; content?: unknown }
    const note = { type: "text", text: `(${context})` }
    const content = typeof message.content === "string" ? [...(message.content ? [{ type: "text", text: message.content }] : []), note] : Array.isArray(message.content) ? [...message.content, note] : [note]
    return messages.map((item, position) => (position === index ? { ...message, content } : item))
}

/** Lê o JSON do subagente de título (aceita cercas de código e texto ao redor). */
export function parseTitleOutput(text: string): { title: string; summary: string } | null {
    const start = text.indexOf("{")
    const end = text.lastIndexOf("}")
    if (start < 0 || end <= start) return null
    try {
        const parsed = JSON.parse(text.slice(start, end + 1)) as { title?: unknown; summary?: unknown }
        if (typeof parsed.title !== "string") return null
        const title = parsed.title.replace(/\s+/g, " ").trim().replace(/^["'“”]+|["'“”.]+$/g, "")
        if (!title || title.length > ASSISTANT_TITLE_GUARD) return null
        const summary = typeof parsed.summary === "string" ? parsed.summary.replace(/\s+/g, " ").trim() : ""
        return { title, summary: summary.length > ASSISTANT_SUMMARY_GUARD ? "" : summary }
    } catch {
        return null
    }
}
