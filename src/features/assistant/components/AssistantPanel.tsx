"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { useQueryClient } from "@tanstack/react-query"
import { assistantKeys, fetchAssistantSessions, useAssistantSessions } from "../hooks/useAssistantSessions"
import { ASSISTANT_DRAFT_TAB, useAssistantTabs } from "../hooks/useAssistantTabs"
import { AssistantChat } from "./chat/AssistantChat"
import { AssistantDraftChat } from "./chat/AssistantDraftChat"
import { AssistantGuideEmptyChat, AssistantGuideTabBanner } from "./AssistantGuideTab"
import { AssistantHeader } from "./AssistantHeader"
import { AssistantSessionTabs } from "./AssistantSessionTabs"
import { AssistantSessionsPanel } from "./AssistantSessionsPanel"
import { useAssistantUi } from "./AssistantUiProvider"

export interface AssistantPanelProps {
    displayName: string
    canConfigure: boolean
    /** Empresa aberta (1º segmento do caminho) ou `null`. */
    slug: string | null
    unavailableReason: string | null
    maximized: boolean
    onToggleMaximize?: () => void
    onClose: () => void
}

/** Conteúdo do chat (cópia do `AgentChatPanel` do Agente Opex): cabeçalho, abas, lista de conversas e o chat ativo. */
export function AssistantPanel({ displayName, canConfigure, slug, unavailableReason, maximized, onToggleMaximize, onClose }: AssistantPanelProps) {
    const sessions = useAssistantSessions()
    const queryClient = useQueryClient()
    // A lista em cache pode estar velha (aba aberta em outra aba do navegador): a limpeza das abas confirma com uma busca
    // direta no servidor — fora da query, para um cancelamento do cache (renomear, arquivar, excluir) não devolver a lista
    // velha como se fosse a resposta. Depois, a query se atualiza sozinha.
    const verify = useCallback(async () => {
        const list = await fetchAssistantSessions()
        void queryClient.invalidateQueries({ queryKey: assistantKeys.sessions() })
        return list
    }, [queryClient])
    const { tabs, ready, open, close, activate, startDraft } = useAssistantTabs(sessions.data, verify)
    const [listOpen, setListOpen] = useState(false)
    const [handoff, setHandoff] = useState<{ sessionId: string; text: string } | null>(null)
    const byId = useMemo(() => new Map((sessions.data ?? []).map((session) => [session.id, session])), [sessions.data])
    const active = tabs.active ?? ASSISTANT_DRAFT_TAB
    const ui = useAssistantUi()
    const pending = ui?.pendingSession ?? null
    const activeGuide = byId.get(active)?.tipo === "guia" ? byId.get(active) : undefined

    // Conversa pedida de fora do chat (ex.: "Voltar à conversa" do guia, ZC-24).
    useEffect(() => {
        if (!ready || !pending) return
        const id = ui?.consumePendingSession()
        if (id) open(id)
    }, [ready, pending, ui, open])

    const openFromList = (id: string) => {
        setListOpen(false)
        const session = byId.get(id)
        // Sessão de guia: reabre o guia na tela (rota do guia, 1º passo da versão ativa), não o chat.
        if (session?.tipo === "guia" && session.guia && ui) {
            ui.requestGuide(session.guia.id, session.guia.rota)
            return
        }
        open(id)
    }

    const newSession = () => {
        startDraft()
        setListOpen(false)
    }

    return (
        <div className="flex h-full min-h-0 flex-col">
            <AssistantHeader displayName={displayName} canConfigure={canConfigure} listOpen={listOpen} onToggleList={() => setListOpen((value) => !value)} onNew={newSession} maximized={maximized} onToggleMaximize={onToggleMaximize} onClose={onClose} />
            <div className="border-b bg-muted/30 pt-1.5">{ready && <AssistantSessionTabs open={tabs.open} active={active} sessions={byId} onActivate={activate} onClose={close} />}</div>
            <div className="relative flex min-h-0 flex-1 flex-col bg-background">
                <AnimatePresence mode="wait" initial={false}>
                    <motion.div key={active} initial={{ opacity: 0, x: 10 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -10 }} transition={{ duration: 0.16 }} className="flex min-h-0 flex-1 flex-col">
                        {!ready ? null : active === ASSISTANT_DRAFT_TAB ? (
                            <AssistantDraftChat
                                displayName={displayName}
                                slug={slug}
                                unavailableReason={unavailableReason}
                                onCreated={(sessionId, text) => {
                                    setHandoff({ sessionId, text })
                                    open(sessionId)
                                }}
                            />
                        ) : (
                            <>
                                {activeGuide?.guia && ui && <AssistantGuideTabBanner title={activeGuide.title} onShowGuide={() => ui.requestGuide(activeGuide.guia!.id, activeGuide.guia!.rota)} />}
                                <AssistantChat
                                    sessionId={active}
                                    displayName={displayName}
                                    slug={slug}
                                    unavailableReason={unavailableReason}
                                    initialText={handoff?.sessionId === active ? handoff.text : undefined}
                                    emptyState={activeGuide ? <AssistantGuideEmptyChat title={activeGuide.title} /> : undefined}
                                />
                            </>
                        )}
                    </motion.div>
                </AnimatePresence>
                <AnimatePresence>
                    {listOpen && (
                        <AssistantSessionsPanel
                            displayName={displayName}
                            activeId={active}
                            onOpen={openFromList}
                            onDeleted={close}
                            onNew={newSession}
                            onClose={() => setListOpen(false)}
                        />
                    )}
                </AnimatePresence>
            </div>
        </div>
    )
}
