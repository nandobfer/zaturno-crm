import { contactPhoneKind } from "@/features/clients/utils/phone"
import { windowState } from "./window"

/**
 * Nova conversa: o que fazer com cada contato do cliente, NESTA ordem:
 *   1. sem celular de WhatsApp → bloqueado;
 *   2. opt-out do contato ou do cliente → bloqueado;
 *   3. conversa com outro responsável → abre a conversa se visível (sem template); fora do escopo,
 *      bloqueado com aviso genérico (sem revelar quem atende);
 *   4. conversa no Bolsão sem `conversations.bolsao` → bloqueado (nem abrir ela pode);
 *   5. janela de 24 h aberta (sem responsável ou comigo) → abre a conversa, sem assumir;
 *   6. demais (sem conversa, janela fechada ou nunca aberta) → template, na mesma conversa.
 * WhatsApp Web (ZC-47): sem janela nem template — a conversa existente abre direto e, sem conversa, ela é criada e
 * aberta para o texto livre (`iniciar`).
 * O servidor monta o DTO com esta regra e reaplica os guardas no envio.
 */

export type StartContactAction = "abrir_conversa" | "template" | "iniciar" | "bloqueado"

export const WEB_START_REASON = "WhatsApp Web: a conversa abre direto, sem template"

export interface StartContactRuleInput {
    celular: string | null
    whatsappValido: boolean
    optOut: boolean
    conversa: {
        /** `null` = a conversa existe, mas está fora do escopo de quem vê. */
        id: string | null
        responsavel: "eu" | "outro" | null
        responsavelNome: string | null
        bolsao: boolean
        janelaExpiraEm: Date | string | null
    } | null
    podeBolsao: boolean
    /** Canal do número escolhido (WhatsApp Web não tem janela nem template). */
    canal?: "meta" | "web"
    now?: Date
}

export interface StartContactRule {
    habilitado: boolean
    acao: StartContactAction
    motivo: string | null
}

const blocked = (motivo: string): StartContactRule => ({ habilitado: false, acao: "bloqueado", motivo })

export function evaluateStartContact(input: StartContactRuleInput): StartContactRule {
    if (!input.celular) return blocked("Sem WhatsApp — só telefone fixo")
    if (!input.whatsappValido) return blocked(contactPhoneKind(input.celular, false) === "fixo" ? "Sem WhatsApp — só telefone fixo" : "Celular inválido para WhatsApp")
    if (input.optOut) return blocked("Contato em opt-out: não recebe mensagens")
    const conversa = input.conversa
    const web = input.canal === "web"
    if (!conversa) return web ? { habilitado: true, acao: "iniciar", motivo: WEB_START_REASON } : { habilitado: true, acao: "template", motivo: null }
    if (conversa.responsavel === "outro") {
        if (!conversa.id) return blocked("Contato em atendimento por outra pessoa")
        return { habilitado: true, acao: "abrir_conversa", motivo: conversa.responsavelNome ? `Em atendimento com ${conversa.responsavelNome}` : "Em atendimento por outra pessoa" }
    }
    if (conversa.bolsao && !input.podeBolsao) return blocked("Conversa no Bolsão: peça a quem pode assumir conversas do Bolsão")
    if (!conversa.id) return blocked("Contato em atendimento por outra pessoa")
    if (web) return { habilitado: true, acao: "abrir_conversa", motivo: WEB_START_REASON }
    const state = windowState(conversa.janelaExpiraEm, input.now)
    if (state === "aberta" || state === "expirando") return { habilitado: true, acao: "abrir_conversa", motivo: "Janela de 24 h aberta: a conversa abre direto, sem template" }
    return { habilitado: true, acao: "template", motivo: null }
}
