"use client"

import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react"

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
 * Lado da página: junta o rascunho da integração (Geral) com o do card registrado. "Alterado" vale se qualquer um
 * mudou; Salvar grava primeiro o Geral (se mudou) e depois o card (se mudou), parando no primeiro erro; Desfazer
 * restaura os dois; o carregando vale enquanto qualquer um grava.
 */
export function useSectionDraftHost(page: { dirty: boolean; pending: boolean; onSave: () => Promise<boolean>; onUndo: () => void }) {
    const [section, setSection] = useState<SectionDraftState>({ dirty: false, pending: false })
    const actions = useRef<SectionDraftActions | null>(null)
    const context = useMemo<SectionDraftContextValue>(
        () => ({
            report: setSection,
            register: (next) => {
                actions.current = next
            },
        }),
        [],
    )
    return {
        context,
        dirty: page.dirty || section.dirty,
        pending: page.pending || section.pending,
        saveAll: async (): Promise<boolean> => {
            if (page.dirty && !(await page.onSave())) return false
            if (section.dirty && actions.current) return actions.current.save()
            return true
        },
        undoAll: () => {
            page.onUndo()
            actions.current?.undo()
        },
    }
}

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
