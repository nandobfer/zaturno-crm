import { formatDistanceStrict } from "date-fns"
import { ptBR } from "date-fns/locale"
import type { FunnelDto, LeadCardDto } from "../types"

/** Payload do `conversation-updated` que o card usa (ids e datas). */
export interface ConversationCardUpdate {
    conversationId: string
    clientId?: string | null
    contactId?: string | null
    ultimaMensagemEm: string | null
    janelaExpiraEm?: string | null
}

/** Situação da conversa no card (módulo puro): janela de 24 h aberta e "há 2 horas" da última mensagem. */
export function cardConversationStatus(card: Pick<LeadCardDto, "ultimaMensagemEm" | "janelaExpiraEm">, now: Date): { janelaAberta: boolean; ultimaMensagem: string | null } {
    const janelaAberta = Boolean(card.janelaExpiraEm && new Date(card.janelaExpiraEm).getTime() > now.getTime())
    const last = card.ultimaMensagemEm ? new Date(card.ultimaMensagemEm) : null
    // Relógio do aparelho um pouco atrás do servidor: mensagem "no futuro" vira "agora".
    const ultimaMensagem = last ? (last.getTime() >= now.getTime() ? "agora" : formatDistanceStrict(last, now, { locale: ptBR, addSuffix: true })) : null
    return { janelaAberta, ultimaMensagem }
}

/** Mantém no card a conversa de mensagem mais recente (evento `conversation-updated`). */
export function applyConversationUpdate<T extends LeadCardDto>(card: T, update: ConversationCardUpdate): T {
    const sameConversation = card.conversationId === update.conversationId
    const isNewer = Boolean(update.ultimaMensagemEm) && (!card.ultimaMensagemEm || update.ultimaMensagemEm! >= card.ultimaMensagemEm)
    if (!sameConversation && !isNewer) return card
    return {
        ...card,
        conversationId: update.conversationId,
        ultimaMensagemEm: update.ultimaMensagemEm ?? card.ultimaMensagemEm,
        janelaExpiraEm: update.janelaExpiraEm !== undefined ? update.janelaExpiraEm : card.janelaExpiraEm,
    }
}

/** O card é da conversa? Mesma conversa, o cliente dela ou, sem cliente, o contato dela. */
const cardOfConversation = (card: LeadCardDto, update: ConversationCardUpdate) =>
    card.conversationId === update.conversationId || (update.clientId ? card.clientId === update.clientId : Boolean(update.contactId) && !card.clientId && card.contactId === update.contactId)

/**
 * Atualiza no cache do quadro a última mensagem e a janela dos cards da conversa, sem refazer a consulta
 * (uma mensagem não recarrega milhares de cards). Devolve o mesmo objeto quando nada muda.
 */
export function applyConversationToFunnel(funnel: FunnelDto, update: ConversationCardUpdate): FunnelDto {
    let changed = false
    const patch = (cards: LeadCardDto[]) =>
        cards.map((card) => {
            if (!cardOfConversation(card, update)) return card
            const next = applyConversationUpdate(card, update)
            if (next !== card) changed = true
            return next
        })
    const colunas = Object.fromEntries(Object.entries(funnel.colunas).map(([key, column]) => [key, { ...column, cards: patch(column.cards) }]))
    const desfechos = { perdido: patch(funnel.desfechos.perdido), opt_out: patch(funnel.desfechos.opt_out) }
    return changed ? { ...funnel, colunas, desfechos } : funnel
}
