"use client"

import { useMemo, useState } from "react"
import { AnimatePresence } from "framer-motion"
import { useMediaQuery } from "@/hooks/useMediaQuery"
import { useAssistantStatus } from "@/features/assistant/hooks/useAssistantSessions"
import { ASSISTANT_MOBILE_MAX } from "@/features/assistant/constants"
import { FloatingSurface } from "../../highlight/FloatingSurface"
import { HighlightLayer } from "../../highlight/HighlightLayer"
import { useHighlightTargets } from "../../highlight/useHighlightTargets"
import { useGuideHost, type ActiveGuide } from "../../hooks/useGuideHost"
import { useGuidePlayer } from "../../hooks/useGuidePlayer"
import { useGuideWindow } from "../../hooks/useGuideRuntime"
import type { GuideAction } from "../../schemas"
import type { GuideScreenContext, GuideWindowDto } from "../../types"
import { withAgentName } from "../../utils/guide-steps"
import { GuidePanel } from "./GuidePanel"
import { GuideStepBody } from "./GuideStepBody"

/**
 * Guia de primeiros passos na tela (ZC-24), montado no `AppShell` junto do FAB do assistente. Sem guia ativo na rota,
 * não renderiza nada. O guia realça os elementos do passo sem escurecer nem bloquear a tela.
 */
export function GuideHost() {
    const status = useAssistantStatus()
    // Tamanho buscado junto do status: o guia só abre (e grava "já viu") com ele resolvido, sem saltar de tamanho.
    const guideWindow = useGuideWindow(Boolean(status.data))
    const host = useGuideHost(Boolean(status.data) && guideWindow.settled)
    if (!status.data || !guideWindow.settled || !host.active) return null
    return (
        <AnimatePresence>
            <ActiveGuideView
                key={host.active.nonce}
                active={host.active}
                agentName={status.data.displayName}
                chatDisabledReason={status.data.available ? null : "O assistente não está disponível no momento"}
                slug={host.slug}
                size={guideWindow.size}
                onClose={host.close}
                onAction={host.runAction}
            />
        </AnimatePresence>
    )
}

interface ActiveGuideViewProps {
    active: ActiveGuide
    agentName: string
    chatDisabledReason: string | null
    slug: string | null
    size: GuideWindowDto
    onClose: () => void
    onAction: (action: GuideAction) => void
}

function ActiveGuideView({ active, agentName, chatDisabledReason, slug, size, onClose, onAction }: ActiveGuideViewProps) {
    const mobile = useMediaQuery(`(max-width: ${ASSISTANT_MOBILE_MAX - 1}px)`) ?? false
    const player = useGuidePlayer(active.guide, { preview: active.preview })
    const [mode, setMode] = useState<"guide" | "chat">("guide")
    const [pendingText, setPendingText] = useState<string | null>(null)
    const items = useHighlightTargets(player.step?.alvos ?? [])
    const anchor = items.find((item) => item.rect)?.rect ?? null
    const { conteudo } = active.guide

    const guideContext = useMemo<GuideScreenContext | null>(
        () =>
            player.step && !active.preview
                ? {
                      id: active.guide.id,
                      versao: active.guide.versao,
                      titulo: conteudo.titulo,
                      passo: player.progress.position,
                      totalPassos: player.progress.total,
                      tituloPasso: withAgentName(player.step.titulo, agentName),
                      textoPasso: withAgentName(player.step.texto, agentName),
                  }
                : null,
        [player.step, player.progress, active, conteudo.titulo, agentName],
    )

    if (!player.step) return null
    return (
        <>
            <HighlightLayer items={items} />
            <FloatingSurface anchor={anchor} mobile={mobile} label={`Guia: ${conteudo.titulo}`} testId="guide-panel" width={size.largura} maxHeight={size.altura} height={mode === "chat" && active.sessionId ? size.altura : undefined}>
                <GuidePanel
                    agentName={agentName}
                    guideTitle={conteudo.titulo}
                    preview={active.preview}
                    mode={mode}
                    sessionId={active.sessionId}
                    slug={slug}
                    chatDisabledReason={chatDisabledReason}
                    guideContext={guideContext}
                    pendingText={pendingText}
                    onSend={(text) => {
                        setPendingText(text)
                        setMode("chat")
                    }}
                    onBackToGuide={() => {
                        setPendingText(null)
                        setMode("guide")
                    }}
                    onClose={onClose}
                >
                    <GuideStepBody
                        step={player.step}
                        index={player.index}
                        agentName={agentName}
                        progress={player.progress}
                        canBack={player.canBack}
                        isLast={player.isLast}
                        onBack={player.back}
                        onNext={player.next}
                        onFinish={onClose}
                        onAction={onAction}
                    />
                </GuidePanel>
            </FloatingSurface>
        </>
    )
}
