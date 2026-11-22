"use client"

import { useCallback, useEffect, useMemo } from "react"
import { z } from "zod"
import { useStoredPreference } from "@/hooks/useStoredPreference"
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

export function useAssistantTabs(sessions: readonly AssistantSessionDto[] | undefined) {
    const [tabs, setTabs] = useStoredPreference<AssistantTabs>(ASSISTANT_TABS_STORAGE_KEY, EMPTY, parse, JSON.stringify)
    const known = useMemo(() => (sessions ? new Set(sessions.map((session) => session.id)) : null), [sessions])

    // Conversa excluída (aqui ou em outra aba) sai das abas.
    useEffect(() => {
        if (!known) return
        const open = tabs.open.filter((id) => known.has(id))
        if (open.length === tabs.open.length) return
        setTabs({ open, active: tabs.active && (tabs.active === ASSISTANT_DRAFT_TAB || known.has(tabs.active)) ? tabs.active : (open.at(-1) ?? null) })
    }, [known, tabs, setTabs])

    const open = useCallback((id: string) => setTabs({ open: [...tabs.open.filter((item) => item !== id), id].slice(-MAX_TABS), active: id }), [tabs, setTabs])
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
