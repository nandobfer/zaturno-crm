"use client"

import { useEffect, type ReactNode } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { ArrowLeft, X } from "lucide-react"
import { AssistantMark } from "@/features/assistant/components/AssistantMark"
import { AssistantChat } from "@/features/assistant/components/chat/AssistantChat"
import type { GuideScreenContext } from "../../types"
import { GuideComposer } from "./GuideComposer"

interface GuidePanelProps {
    agentName: string
    guideTitle: string
    preview: boolean
    mode: "guide" | "chat"
    /** Sessão do guia no assistente (o chat do rodapé). */
    sessionId: string | null
    slug: string | null
    chatDisabledReason: string | null
    guideContext: GuideScreenContext | null
    pendingText: string | null
    onSend: (text: string) => void
    onBackToGuide: () => void
    onClose: () => void
    children: ReactNode
}

/**
 * Conteúdo do painel do guia (ZC-24), com a identidade do agente assistente (marca e nome configurado). O rodapé
 * manda a pergunta ao agente com o guia e o passo à vista e o painel passa para o chat da MESMA sessão, sem perder o
 * guia ("Voltar ao guia"). Fecha pelo X ou pelo Esc — nunca por clique fora.
 */
export function GuidePanel({ agentName, guideTitle, preview, mode, sessionId, slug, chatDisabledReason, guideContext, pendingText, onSend, onBackToGuide, onClose, children }: GuidePanelProps) {
    useEffect(() => {
        const onKey = (event: KeyboardEvent) => {
            if (event.key === "Escape" && !event.defaultPrevented) onClose()
        }
        window.addEventListener("keydown", onKey)
        return () => window.removeEventListener("keydown", onKey)
    }, [onClose])

    return (
        <>
            <header className="flex shrink-0 items-center gap-2.5 border-b px-4 py-2.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-foreground/90">
                    <AssistantMark />
                </span>
                <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold" data-testid="guide-agent-name">
                        {agentName}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">
                        {preview ? "Prévia · " : ""}
                        {guideTitle}
                    </p>
                </div>
                {mode === "chat" && (
                    <button type="button" onClick={onBackToGuide} className="rounded p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground" aria-label="Voltar ao guia" title="Voltar ao guia">
                        <ArrowLeft className="h-4 w-4" aria-hidden />
                    </button>
                )}
                <button type="button" onClick={onClose} className="rounded p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground" aria-label="Fechar guia" title="Fechar guia">
                    <X className="h-4 w-4" aria-hidden />
                </button>
            </header>
            <AnimatePresence mode="wait" initial={false}>
                {mode === "chat" && sessionId ? (
                    <motion.div key="chat" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.16 }} className="flex min-h-0 flex-1 flex-col max-md:h-[360px] max-md:max-h-[50vh] max-md:flex-none">
                        <AssistantChat sessionId={sessionId} displayName={agentName} slug={slug} unavailableReason={chatDisabledReason} initialText={pendingText ?? undefined} guide={guideContext} embedded />
                    </motion.div>
                ) : (
                    <motion.div key="guide" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.16 }} className="min-h-0 overflow-y-auto">
                        {children}
                        {!preview && sessionId && <GuideComposer agentName={agentName} disabledReason={chatDisabledReason} onSend={onSend} />}
                    </motion.div>
                )}
            </AnimatePresence>
        </>
    )
}
