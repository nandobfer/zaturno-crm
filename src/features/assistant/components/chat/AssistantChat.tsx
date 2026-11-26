"use client"

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { Skeleton } from "@/components/ui/skeleton"
import { ErrorState } from "@/components/feedback/ErrorState"
import { useAssistantSession, useAssistantStatus } from "../../hooks/useAssistantSessions"
import { useAssistantTurn } from "../../hooks/useAssistantTurn"
import { ReportDownloadContext } from "../../hooks/useReportDownload"
import { DEFAULT_ASSISTANT_AVATAR } from "../../avatar"
import { ASSISTANT_ATTACH_RETRY_MS } from "../../constants"
import { AssistantComposer } from "./AssistantComposer"
import { AssistantEmptyChat } from "./AssistantEmptyChat"
import { AssistantMessageList, buildChatItems } from "./AssistantMessageList"
import type { GuideScreenContext } from "@/features/guides/types"

interface AssistantChatProps {
    sessionId: string
    displayName: string
    slug: string | null
    /** Primeira mensagem digitada na "Nova conversa" (enviada ao abrir). */
    initialText?: string
    unavailableReason?: string | null
    /** Guia e passo à vista (chat dentro do painel do guia, ZC-24). */
    guide?: GuideScreenContext | null
    embedded?: boolean
    /** Estado vazio próprio (ex.: aba da sessão de um guia); sem ele, as sugestões de sempre. */
    emptyState?: ReactNode
}

/** Conversa aberta (cópia do `OpexChat`): mensagens, resposta ao vivo, confirmações e o campo. */
export function AssistantChat({ sessionId, displayName, slug, initialText, unavailableReason, guide, embedded, emptyState }: AssistantChatProps) {
    const detail = useAssistantSession(sessionId)
    // Mesma query do FAB: o avatar configurado na integração chega sem requisição nova.
    const status = useAssistantStatus()
    const avatar = status.data?.avatar ?? DEFAULT_ASSISTANT_AVATAR
    const turn = useAssistantTurn(sessionId, slug, { guide, embedded })
    const sentInitial = useRef(false)

    useEffect(() => {
        if (!initialText || sentInitial.current) return
        sentInitial.current = true
        void turn.send(initialText)
    }, [initialText, turn])

    const items = useMemo(() => buildChatItems(detail.data?.messages ?? [], turn.pendingUser, turn.live), [detail.data?.messages, turn.pendingUser, turn.live])
    const remoteRunning = detail.data?.session.status === "running"
    const running = turn.running || remoteRunning
    const turnKey = remoteRunning ? `${sessionId}:${detail.data?.session.lastMessageAt ?? ""}` : null
    const attachedKey = useRef<string | null>(null)
    const [retry, setRetry] = useState(0)
    const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
    useEffect(() => () => clearTimeout(retryTimer.current ?? undefined), [])

    // Resposta em andamento (chat reaberto, página recarregada, turno de outra aba): reconecta ao vivo uma vez por turno.
    // Reage ao estado da conversa, então vale para toda forma de abrir o chat (ZC-55). Se a conexão cair no meio, tenta
    // de novo depois de um recuo curto enquanto a conversa seguir "respondendo".
    useEffect(() => {
        if (!turnKey || turn.running || attachedKey.current === turnKey) return
        attachedKey.current = turnKey
        void turn.attach(sessionId).then((outcome) => {
            if (outcome !== "dropped") return
            retryTimer.current = setTimeout(() => {
                attachedKey.current = null
                setRetry((value) => value + 1)
            }, ASSISTANT_ATTACH_RETRY_MS)
        })
    }, [turnKey, turn, sessionId, retry])
    const providerValue = useMemo(() => ({ companySlug: slug }), [slug])

    return (
        <ReportDownloadContext.Provider value={providerValue}>
            <div className="flex min-h-0 flex-1 flex-col">
                {detail.isLoading ? (
                    <div className="flex-1 space-y-3 p-4" aria-busy>
                        <Skeleton className="ml-auto h-10 w-2/3" />
                        <Skeleton className="h-16 w-3/4" />
                    </div>
                ) : detail.isError ? (
                    <div className="flex flex-1 items-center justify-center p-4">
                        <ErrorState title="Não foi possível abrir a conversa" description="Tente novamente em instantes." onRetry={() => void detail.refetch()} />
                    </div>
                ) : items.length === 0 && emptyState ? (
                    emptyState
                ) : items.length === 0 ? (
                    <AssistantEmptyChat displayName={displayName} onPick={(text) => void turn.send(text)} disabled={Boolean(unavailableReason) || running} />
                ) : (
                    <AssistantMessageList displayName={displayName} avatar={avatar} items={items} busy={running} onDecide={(actionId, decision) => void turn.decide(actionId, decision)} onRetry={(text) => void turn.send(text)} />
                )}
                {remoteRunning && !turn.running && <p className="px-4 pb-1 text-[11px] text-muted-foreground" role="status">Respondendo em outra aba…</p>}
                <AssistantComposer displayName={displayName} running={running} onSend={(text) => void turn.send(text)} onStop={turn.stop} disabledReason={unavailableReason} />
            </div>
        </ReportDownloadContext.Provider>
    )
}
