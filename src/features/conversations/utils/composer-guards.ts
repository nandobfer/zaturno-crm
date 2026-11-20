import { windowState } from "./window"

/**
 * Guardas do compositor (FR-035), NESTA ordem:
 *   1. conversa assumida por outro usuário (exceto para quem tem `conversations.reply_others`);
 *   2. cliente em opt-out;
 *   3. janela de 24 h expirada (ou nunca aberta) → só template;
 *   4. contato sem conversa → só template.
 * Os mesmos guardas são reaplicados no servidor antes de enviar.
 */

export type ComposerBlock = "assumida_outro" | "opt_out" | "janela_expirada" | "sem_conversa"

export interface ComposerGuardInput {
    currentUserId: string
    responsavelId: string | null
    responsavelNome?: string | null
    /** `conversations.reply_others`: responde conversas assumidas por outra pessoa (GO-DEV-752). */
    canReplyOthers?: boolean
    optOut: boolean
    hasConversation: boolean
    janelaExpiraEm: Date | string | null
    now?: Date
}

export interface ComposerGuardResult {
    canSendText: boolean
    canSendTemplate: boolean
    block: ComposerBlock | null
    message: string | null
}

const MESSAGES: Record<ComposerBlock, string> = {
    assumida_outro: "Esta conversa foi assumida por outra pessoa. Só quem assumiu pode responder.",
    opt_out: "O cliente pediu para não receber mensagens (opt-out). O envio está bloqueado.",
    janela_expirada: "A janela de 24 h do WhatsApp está fechada. Envie um template aprovado para retomar a conversa.",
    sem_conversa: "Contato sem conversa. Para iniciar, envie um template aprovado.",
}

export function evaluateComposer(input: ComposerGuardInput): ComposerGuardResult {
    const block = (reason: ComposerBlock, template: boolean): ComposerGuardResult => ({
        canSendText: false,
        canSendTemplate: template,
        block: reason,
        message: reason === "assumida_outro" && input.responsavelNome ? `Esta conversa foi assumida por ${input.responsavelNome}. Só quem assumiu pode responder.` : MESSAGES[reason],
    })
    if (input.responsavelId && input.responsavelId !== input.currentUserId && !input.canReplyOthers) return block("assumida_outro", false)
    if (input.optOut) return block("opt_out", false)
    if (input.hasConversation) {
        const state = windowState(input.janelaExpiraEm, input.now)
        if (state === "expirada" || state === "nunca") return block("janela_expirada", true)
    } else {
        return block("sem_conversa", true)
    }
    return { canSendText: true, canSendTemplate: true, block: null, message: null }
}
