"use client"

import { useEffect } from "react"
import { MessageCircle } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useMediaQuery } from "@/hooks/useMediaQuery"
import { ASSISTANT_MOBILE_MAX } from "@/features/assistant/constants"
import { AssistantMark } from "@/features/assistant/components/AssistantMark"
import { useAssistantUi } from "@/features/assistant/components/AssistantUiProvider"
import { useAssistantStatus } from "@/features/assistant/hooks/useAssistantSessions"
import { FloatingSurface } from "../../highlight/FloatingSurface"
import { HighlightLayer } from "../../highlight/HighlightLayer"
import { useHighlightTargets } from "../../highlight/useHighlightTargets"

const CAPTION_SELECTOR = '[data-testid="agent-highlight-caption"]'

/**
 * Realce pedido pelo agente assistente durante a conversa (ZC-24): o mesmo realce do guia, com a legenda dele e
 * "Entendi". Não expira; some ao interagir com a tela (clique ou tecla fora da legenda), com "Entendi", ao trocar de
 * rota ou ao fechar o chat (regras no `AssistantUiProvider`).
 */
export function AgentHighlight() {
    const ui = useAssistantUi()
    const status = useAssistantStatus()
    const action = ui?.agentHighlight ?? null
    const mobile = useMediaQuery(`(max-width: ${ASSISTANT_MOBILE_MAX - 1}px)`) ?? false
    const items = useHighlightTargets(action?.alvos ?? [], Boolean(action))
    const clear = ui?.clearAgentHighlight

    useEffect(() => {
        if (!action || !clear) return
        const outside = (event: Event) => {
            const target = event.target
            if (target instanceof Element && target.closest(CAPTION_SELECTOR)) return
            clear()
        }
        // Na fase de captura, sem impedir nada: o clique segue para o elemento normalmente.
        document.addEventListener("pointerdown", outside, true)
        document.addEventListener("keydown", outside, true)
        return () => {
            document.removeEventListener("pointerdown", outside, true)
            document.removeEventListener("keydown", outside, true)
        }
    }, [action, clear])

    if (!ui || !action) return null
    const anchor = items.find((item) => item.rect)?.rect ?? null
    return (
        <>
            <HighlightLayer items={items} testId="agent-highlight-layer" />
            <FloatingSurface anchor={anchor} mobile={mobile} label="Destaque do assistente" testId="agent-highlight-caption" className="md:w-[300px]">
                <div className="flex items-start gap-2.5 px-3.5 py-3">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-foreground/90">
                        <AssistantMark />
                    </span>
                    <div className="min-w-0 flex-1 space-y-2">
                        {status.data && <p className="text-xs font-semibold">{status.data.displayName}</p>}
                        <p className="text-sm" aria-live="polite">
                            {action.legenda}
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                            <Button type="button" size="sm" onClick={ui.clearAgentHighlight}>
                                Entendi
                            </Button>
                            {ui.minimizedForHighlight && (
                                <Button type="button" size="sm" variant="outline" onClick={ui.returnToChat}>
                                    <MessageCircle className="h-4 w-4" aria-hidden />
                                    Voltar à conversa
                                </Button>
                            )}
                        </div>
                    </div>
                </div>
            </FloatingSurface>
        </>
    )
}
