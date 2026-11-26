"use client"

import { useCallback } from "react"
import { useMediaQuery } from "@/hooks/useMediaQuery"
import { isMarkedHistoryEntry, pushUrlParams } from "@/features/cadastros/hooks/useUrlFilters"

/** Marca, no estado do histórico, da entrada empilhada ao abrir a conversa pela lista no celular. */
export const INBOX_CONVERSATION_ENTRY = "crmInboxConversation"

/** Mesmo ponto de quebra do `InboxView` (`md`): abaixo dele a tela mostra a lista OU a conversa. */
export const INBOX_SPLIT_QUERY = "(min-width: 768px)"

interface InboxHistoryOptions {
    /** Conversa aberta agora (`""`/`null` = lista). */
    activeId: string | null
    /** Troca a conversa pela URL (`replaceState`, como os filtros). */
    select: (id: string) => void
    /** Fecha a conversa (e o painel) pela URL (`replaceState`). */
    close: () => void
}

/**
 * Voltar do Atendimento (ZC-59, decisão do dono que diverge do Opex): no celular, abrir a conversa pela lista
 * empilha UMA entrada (marcada), e o voltar do aparelho volta para a lista com os filtros; o "Voltar" da tela faz o
 * mesmo `history.back()`. Por link direto (`?conversa=` do funil, de um aviso) não há entrada para desfazer: o
 * "Voltar" fecha pela URL. Computador, troca entre conversas e o painel do cliente continuam com `replaceState`.
 */
export function useInboxHistory({ activeId, select, close }: InboxHistoryOptions) {
    const split = useMediaQuery(INBOX_SPLIT_QUERY)
    const open = useCallback(
        (id: string) => {
            if (split === false && !activeId) pushUrlParams({ conversa: id, painel: null }, INBOX_CONVERSATION_ENTRY)
            else select(id)
        },
        [activeId, select, split],
    )
    const back = useCallback(() => {
        if (isMarkedHistoryEntry(INBOX_CONVERSATION_ENTRY)) window.history.back()
        else close()
    }, [close])
    return { open, back }
}
