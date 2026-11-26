"use client"

import { useCallback, useEffect, useRef } from "react"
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

/** Abertura do Atendimento montado agora (um por vez), para quem abre conversa por código de dentro dele. */
let mountedInbox: { pathname: string; open: (id: string) => void } | null = null

/**
 * Abre a conversa no Atendimento: se a tela já está aberta neste endereço (ex.: "Nova conversa" ou o "Abrir" de um
 * aviso dentro do próprio Atendimento), pela mesma regra da lista — no celular, uma entrada marcada que o voltar
 * desfaz —, e não por `router.push`, que empilharia uma entrada sem marca e faria o "Voltar" da tela deixar duas
 * entradas iguais (o voltar seguinte não muda nada). De fora do Atendimento, navega normalmente.
 */
export function openConversation(router: { push: (href: string) => void }, slug: string, conversationId: string): void {
    const inbox = mountedInbox
    if (inbox && window.location.pathname === inbox.pathname && inbox.pathname === `/${slug}/atendimento`) inbox.open(conversationId)
    else router.push(`/${slug}/atendimento?conversa=${conversationId}`)
}

/**
 * Voltar do Atendimento (ZC-59, decisão do dono que diverge do Opex): no celular, abrir a conversa pela lista
 * empilha UMA entrada (marcada), e o voltar do aparelho volta para a lista com os filtros; o "Voltar" da tela faz o
 * mesmo `history.back()`. Por link direto (`?conversa=` do funil, de um aviso fora do Atendimento) não há entrada
 * para desfazer: o "Voltar" fecha pela URL. Computador, troca entre conversas e o painel do cliente continuam com
 * `replaceState`. Aberturas por código de dentro da tela passam por `openConversation`.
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
    const openRef = useRef(open)
    useEffect(() => {
        openRef.current = open
    }, [open])
    useEffect(() => {
        const entry = { pathname: window.location.pathname, open: (id: string) => openRef.current(id) }
        mountedInbox = entry
        return () => {
            if (mountedInbox === entry) mountedInbox = null
        }
    }, [])
    const back = useCallback(() => {
        if (isMarkedHistoryEntry(INBOX_CONVERSATION_ENTRY)) window.history.back()
        else close()
    }, [close])
    return { open, back }
}
