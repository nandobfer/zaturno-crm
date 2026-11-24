import { windowState } from "./window"

/**
 * Guardas do compositor, NESTA ordem:
 *   0. número de WhatsApp da conversa sem uso (ZC-37): desativado, removido ou conversa sem número — nada sai;
 *   1. conversa assumida por outro usuário (exceto para quem tem `conversations.reply_others`);
 *   2. cliente em opt-out;
 *   3. janela de 24 h expirada (ou nunca aberta) → só template;
 *   4. contato sem conversa → só template.
 * Os mesmos guardas são reaplicados no servidor antes de enviar.
 */

export type ComposerBlock = "numero_desativado" | "numero_removido" | "sem_numero" | "assumida_outro" | "opt_out" | "janela_expirada" | "sem_conversa"

export interface ComposerGuardInput {
    currentUserId: string
    responsavelId: string | null
    responsavelNome?: string | null
    /** `conversations.reply_others`: responde conversas assumidas por outra pessoa. */
    canReplyOthers?: boolean
    optOut: boolean
    hasConversation: boolean
    janelaExpiraEm: Date | string | null
    /** Número da conversa (`null` = conversa sem número; ausente = não conferido aqui, o servidor confere). */
    numero?: { ativo: boolean; removido: boolean } | null
    now?: Date
}

export interface ComposerGuardResult {
    canSendText: boolean
    canSendTemplate: boolean
    block: ComposerBlock | null
    message: string | null
}

const MESSAGES: Record<ComposerBlock, string> = {
    numero_desativado: "O número desta conversa está desativado. Ative-o em Configurações › WhatsApp para responder.",
    numero_removido: "O número desta conversa foi removido.",
    sem_numero: "Esta conversa não tem número de WhatsApp. Cadastre um número em Configurações › WhatsApp.",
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
    if (input.numero === null) return block("sem_numero", false)
    if (input.numero?.removido) return block("numero_removido", false)
    if (input.numero && !input.numero.ativo) return block("numero_desativado", false)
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
