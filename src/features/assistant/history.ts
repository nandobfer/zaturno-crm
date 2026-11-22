import { ASSISTANT_HISTORY_CHAR_BUDGET, ASSISTANT_SUMMARY_GUARD, ASSISTANT_TITLE_GUARD } from "./constants"

/**
 * Histórico enviado ao modelo (módulo PURO; cópia de `history.ts` do Agente Opex). Cada mensagem guardada carrega
 * as mensagens da AI SDK do turno inteiro, então o corte é sempre por turno — nunca separa uma chamada do resultado.
 */

export interface StoredTurnMessages {
    role: "user" | "assistant"
    modelMessages: unknown[]
}

export function selectHistory(stored: readonly StoredTurnMessages[], summary: string, budget = ASSISTANT_HISTORY_CHAR_BUDGET): { messages: unknown[]; omitted: number } {
    const kept: StoredTurnMessages[] = []
    let used = 0
    for (let index = stored.length - 1; index >= 0; index--) {
        const item = stored[index]!
        const size = (JSON.stringify(item.modelMessages) ?? "").length
        if (kept.length > 0 && used + size > budget) break
        kept.unshift(item)
        used += size
    }
    // O histórico precisa começar por uma mensagem do usuário.
    while (kept.length > 1 && kept[0]!.role !== "user") kept.shift()
    const omitted = stored.length - kept.length
    const messages = kept.flatMap((item) => item.modelMessages)
    if (omitted > 0 && summary.trim()) {
        messages.unshift({ role: "user", content: `(Contexto: ${omitted} mensagens antigas desta conversa foram omitidas. Resumo até aqui: ${summary.trim()})` }, { role: "assistant", content: "Entendido." })
    }
    return { messages, omitted }
}

/** Tira o raciocínio dos turnos já gravados (a Anthropic recusa o bloco assinado reenviado). */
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

/** Acrescenta o contexto do turno (data e hora) à última mensagem do usuário, só no envio. */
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
