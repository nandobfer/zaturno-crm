/**
 * Janela de 24 h do WhatsApp (FR-036): conta a partir da última interação do cliente (mensagem
 * ou clique em botão). Distingue "nunca abriu" de "expirou".
 */

export const WINDOW_MS = 24 * 3_600_000
export const EXPIRING_MS = 2 * 3_600_000

export type WindowState = "nunca" | "aberta" | "expirando" | "expirada"

export function windowState(expiresAt: Date | string | null | undefined, now = new Date()): WindowState {
    if (!expiresAt) return "nunca"
    const remaining = new Date(expiresAt).getTime() - now.getTime()
    if (remaining <= 0) return "expirada"
    return remaining <= EXPIRING_MS ? "expirando" : "aberta"
}
