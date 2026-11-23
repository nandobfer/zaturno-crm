import type { AssistantLiveMessage, AssistantPart, AssistantStreamLine } from "./types"

/**
 * Redutor puro da resposta em andamento (cópia de `live-message.ts` do Agente Opex): o cliente aplica as linhas do
 * stream; textos consecutivos se juntam numa parte só.
 */

export function startLiveMessage(messageId: string, startedAt: string): AssistantLiveMessage {
    return { id: messageId, parts: [], startedAt, thinking: true }
}

function appendText(parts: AssistantPart[], text: string): AssistantPart[] {
    const last = parts.at(-1)
    if (last && last.type === "text") return [...parts.slice(0, -1), { ...last, text: last.text + text }]
    return [...parts, { type: "text", text }]
}

export function applyLiveLine(live: AssistantLiveMessage | null, line: AssistantStreamLine): AssistantLiveMessage | null {
    switch (line.type) {
        case "turn-start":
            return startLiveMessage(line.messageId, line.startedAt)
        case "turn-end":
            return null
        case "ping":
        case "session":
        case "user-message":
        case "client-action":
            return live
    }
    if (!live) return live
    switch (line.type) {
        case "thinking":
            return { ...live, thinking: true }
        case "text-delta":
            return line.text ? { ...live, thinking: false, parts: appendText(live.parts, line.text) } : live
        case "step-start":
            if (live.parts.some((part) => part.type === "step" && part.id === line.id)) return live
            return { ...live, thinking: false, parts: [...live.parts, { type: "step", id: line.id, label: line.label, state: "running", errorCode: null, confirmation: null }] }
        case "step-end":
            return {
                ...live,
                thinking: true,
                parts: live.parts.map((part) => {
                    if (part.type !== "step" || part.id !== line.id) return part
                    const arquivo = line.arquivo ?? part.arquivo
                    return { ...part, state: line.state, errorCode: line.errorCode, confirmation: line.confirmation ?? part.confirmation, ...(arquivo ? { arquivo } : {}) }
                }),
            }
    }
}

/** Texto final da resposta. */
export function partsText(parts: readonly AssistantPart[] | readonly { type: string; text?: string }[]): string {
    return parts
        .filter((part): part is { type: "text"; text: string } => part.type === "text" && typeof (part as { text?: unknown }).text === "string")
        .map((part) => part.text)
        .join("")
        .trim()
}
