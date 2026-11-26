"use client"

import { useCallback, useEffect, useMemo, useRef } from "react"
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

/** Busca a lista de conversas de novo (iniciada agora); `undefined` = sem resposta. */
export type VerifyAssistantSessions = () => Promise<readonly AssistantSessionDto[] | undefined>

/**
 * Limpeza: conversa excluída (aqui ou em outra aba) ou guia desativado/arquivado sai das abas — mas só depois que uma
 * busca da lista feita DEPOIS de a conversa aparecer como desconhecida confirma que ela não existe. A lista em cache
 * pode estar desatualizada: as abas são compartilhadas entre as abas do navegador (evento `storage`), e outra aba com
 * o chat aberto não conhece a conversa recém-criada aqui. Apagar pela lista em cache fechava a aba nova e voltava
 * para a anterior. Se a busca falhar, nada sai.
 */
export function useAssistantTabs(sessions: readonly AssistantSessionDto[] | undefined, verify?: VerifyAssistantSessions) {
    const [tabs, setTabs] = useStoredPreference<AssistantTabs>(ASSISTANT_TABS_STORAGE_KEY, EMPTY, parse, JSON.stringify)
    const known = useMemo(() => (sessions ? new Set(sessions.map((session) => session.id)) : null), [sessions])
    const checking = useRef(new Set<string>())
    const verifyRef = useRef(verify)
    useEffect(() => {
        verifyRef.current = verify
    }, [verify])

    useEffect(() => {
        const check = verifyRef.current
        if (!known || !check) return
        const missing = tabs.open.filter((id) => !known.has(id) && !checking.current.has(id))
        if (!missing.length) return
        missing.forEach((id) => checking.current.add(id))
        void check()
            .then((list) => {
                if (!list) return
                const confirmed = new Set(list.map((session) => session.id))
                const gone = new Set(missing.filter((id) => !confirmed.has(id)))
                if (!gone.size) return
                const current = readTabs()
                const open = current.open.filter((id) => !gone.has(id))
                if (open.length === current.open.length) return
                const keepActive = current.active !== null && !gone.has(current.active)
                setTabs({ open, active: keepActive ? current.active : (open.at(-1) ?? null) })
            })
            .catch(() => undefined)
            .finally(() => missing.forEach((id) => checking.current.delete(id)))
    }, [known, tabs, setTabs])

    const open = useCallback((id: string) => setTabs(withTabOpened(tabs, id)), [tabs, setTabs])
    // Lê as abas atuais (não as da closure): também é chamada no fim de uma exclusão, depois de outras mudanças.
    const close = useCallback(
        (id: string) => {
            const current = readTabs()
            if (!current.open.includes(id) && current.active !== id) return
            const rest = current.open.filter((item) => item !== id)
            setTabs({ open: rest, active: current.active === id ? (rest.at(-1) ?? null) : current.active })
        },
        [setTabs],
    )
    const activate = useCallback((id: string) => setTabs({ ...tabs, active: id }), [tabs, setTabs])
    const startDraft = useCallback(() => setTabs({ ...tabs, active: ASSISTANT_DRAFT_TAB }), [tabs, setTabs])

    return { tabs, ready: sessions !== undefined, open, close, activate, startDraft }
}
