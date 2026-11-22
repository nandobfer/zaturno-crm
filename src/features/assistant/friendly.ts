import { ASSISTANT_DOMAIN_LABELS, ASSISTANT_FRIENDLY_ERRORS, ASSISTANT_STEP_FALLBACK_LABEL, type AssistantFriendlyError } from "./constants"

/**
 * Linguagem amigável do chat (módulo PURO): o rótulo do passo vem do domínio da ferramenta e os erros viram frases
 * humanas por código. O nome da ferramenta e o texto técnico ficam só no servidor (log).
 */

const DOC_TOOLS = new Set(["list_app_docs", "read_app_doc", "search_app_docs"])

export function stepLabelOf(tool: { name: string; group: string; risk: "read" | "write" | "destructive" }): string {
    const group = DOC_TOOLS.has(tool.name) ? "docs" : tool.group
    const labels = ASSISTANT_DOMAIN_LABELS[group]
    if (!labels) return ASSISTANT_STEP_FALLBACK_LABEL
    return tool.risk === "read" ? labels.read : labels.write
}

/** Código (das rotas, do MCP ou do turno) → chave da mensagem humana. */
export function friendlyErrorKey(code: string | null | undefined): AssistantFriendlyError {
    switch (code) {
        case "FORBIDDEN":
        case "HTTP_403":
        case "TOKEN_SCOPE":
        case "TERMS_ACCEPTANCE_REQUIRED":
        case "COMPANY_SETUP_REQUIRED":
        case "VIEW_AS_READ_ONLY":
        case "forbidden":
            return "forbidden"
        case "NOT_FOUND":
        case "HTTP_404":
        case "NO_COMPANY":
        case "notFound":
            return "notFound"
        case "INVALID_INPUT":
        case "HTTP_400":
        case "COMPANY_REQUIRED":
        case "invalid":
            return "invalid"
        case "ASSISTANT_SESSION_BUSY":
        case "busy":
            return "busy"
        case "ASSISTANT_UNAVAILABLE":
        case "unavailable":
            return "unavailable"
        case "provider":
            return "provider"
        case "timeout":
            return "timeout"
        case "interrupted":
            return "interrupted"
        case "stale":
            return "stale"
        case "network":
            return "network"
        default:
            return "generic"
    }
}

export const friendlyError = (code: string | null | undefined) => ASSISTANT_FRIENDLY_ERRORS[friendlyErrorKey(code)]

/** Código do texto de erro do executor (`CÓDIGO: mensagem`). */
export function errorCodeOfToolText(text: string): string {
    const match = /^([A-Z][A-Z0-9_]+):/.exec(text.trim())
    return match?.[1] ?? "ERRO"
}

/** Título de reserva: "Conversa de 21/11". */
export function fallbackSessionTitle(date: Date): string {
    const day = String(date.getDate()).padStart(2, "0")
    const month = String(date.getMonth() + 1).padStart(2, "0")
    return `Conversa de ${day}/${month}`
}
