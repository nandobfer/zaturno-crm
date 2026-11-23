"use client"

import { useCallback, useEffect, useMemo } from "react"
import { z } from "zod"
import { readStoredPreference, useStoredPreference, writeStoredPreference } from "@/hooks/useStoredPreference"
import { ASSISTANT_TABS_STORAGE_KEY } from "../constants"
import type { AssistantSessionDto } from "../types"

/** Abas abertas do chat (cópia de `useOpexTabs` do Agente Opex), lembradas neste navegador. `draft` = "Nova conversa". */

export const ASSISTANT_DRAFT_TAB = "draft"
const MAX_TABS = 6

const tabsSchema = z.object({ open: z.array(z.string()).max(20), active: z.string().nullable() })
export type AssistantTabs = z.infer<typeof tabsSchema>
const EMPTY: AssistantTabs = { open: [], active: null }

const parse = (raw: string): AssistantTabs | null => {
    try {
        const parsed = tabsSchema.safeParse(JSON.parse(raw))
        return parsed.success ? parsed.data : null
    } catch {
        return null
    }
}

/** Abre a aba (vai para o fim, sem repetir, até 6) e a torna a ativa. */
export function withTabOpened(tabs: AssistantTabs, id: string): AssistantTabs {
    return { open: [...tabs.open.filter((item) => item !== id), id].slice(-MAX_TABS), active: id }
}

/** Mesma leitura do `useStoredPreference` (inclusive a memória quando o localStorage está bloqueado). */
function readTabs(): AssistantTabs {
    const raw = readStoredPreference(ASSISTANT_TABS_STORAGE_KEY)
    return (raw && parse(raw)) || EMPTY
}

/**
 * Abre uma conversa nas abas do chat de FORA do painel (ex.: a sessão do guia de primeiros passos, ZC-24, criada
 * com o chat fechado). As instâncias de `useAssistantTabs` se atualizam juntas.
 */
export function openAssistantTab(id: string): void {
    writeStoredPreference(ASSISTANT_TABS_STORAGE_KEY, JSON.stringify(withTabOpened(readTabs(), id)))
}

/**
 * `fresh`: a lista de sessões já foi buscada de novo (sem busca em andamento). A limpeza das abas só roda com a
 * lista atualizada: com a lista em cache, ela apagaria a aba de uma conversa recém-criada (rascunho ou guia).
 */
export function useAssistantTabs(sessions: readonly AssistantSessionDto[] | undefined, fresh = true) {
    const [tabs, setTabs] = useStoredPreference<AssistantTabs>(ASSISTANT_TABS_STORAGE_KEY, EMPTY, parse, JSON.stringify)
    const known = useMemo(() => (sessions ? new Set(sessions.map((session) => session.id)) : null), [sessions])

    // Conversa excluída (aqui ou em outra aba) ou guia desativado/arquivado sai das abas.
    useEffect(() => {
        if (!known || !fresh) return
        const open = tabs.open.filter((id) => known.has(id))
        if (open.length === tabs.open.length) return
        setTabs({ open, active: tabs.active && (tabs.active === ASSISTANT_DRAFT_TAB || known.has(tabs.active)) ? tabs.active : (open.at(-1) ?? null) })
    }, [known, fresh, tabs, setTabs])

    const open = useCallback((id: string) => setTabs(withTabOpened(tabs, id)), [tabs, setTabs])
    const close = useCallback(
        (id: string) => {
            const rest = tabs.open.filter((item) => item !== id)
            setTabs({ open: rest, active: tabs.active === id ? (rest.at(-1) ?? null) : tabs.active })
        },
        [tabs, setTabs],
    )
    const activate = useCallback((id: string) => setTabs({ ...tabs, active: id }), [tabs, setTabs])
    const startDraft = useCallback(() => setTabs({ ...tabs, active: ASSISTANT_DRAFT_TAB }), [tabs, setTabs])

    return { tabs, ready: sessions !== undefined, open, close, activate, startDraft }
}
