"use client"

import { createContext, useContext, useEffect, useRef } from "react"

/** Estado de um card com rascunho próprio (ex.: Planos) que o rodapé único da página grava e desfaz. */
export interface SectionDraftState {
    dirty: boolean
    pending: boolean
}

export interface SectionDraftActions {
    /** Grava o rascunho do card; `true` se gravou. */
    save: () => Promise<boolean>
    undo: () => void
}

interface SectionDraftContextValue {
    report: (state: SectionDraftState) => void
    register: (actions: SectionDraftActions | null) => void
}

export const SectionDraftContext = createContext<SectionDraftContextValue | null>(null)

/**
 * Liga o rascunho de um card ao rodapé "Desfazer"/"Salvar" da página da integração (ZC-9): a página fica com um só
 * par de botões, que grava e desfaz também o card. Fora da página (sem provedor), não faz nada.
 */
export function useSectionDraft({ dirty, pending, save, undo }: SectionDraftState & SectionDraftActions) {
    const ctx = useContext(SectionDraftContext)
    const latest = useRef<SectionDraftActions>({ save, undo })

    useEffect(() => {
        latest.current = { save, undo }
    })

    useEffect(() => {
        if (!ctx) return
        ctx.register({ save: () => latest.current.save(), undo: () => latest.current.undo() })
        return () => {
            ctx.register(null)
            ctx.report({ dirty: false, pending: false })
        }
    }, [ctx])

    useEffect(() => {
        ctx?.report({ dirty, pending })
    }, [ctx, dirty, pending])
}
