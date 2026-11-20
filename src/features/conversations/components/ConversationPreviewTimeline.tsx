"use client"

import { useMemo, useState } from "react"
import { cn } from "@/lib/utils"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { useConversationRealtime } from "../hooks/useConversationRealtime"
import { useConversationTimeline } from "../hooks/useConversationTimeline"
import type { MessageDto } from "../types"
import { MediaViewer } from "./MediaViewer"
import { MessageTimeline } from "./MessageTimeline"

interface ConversationPreviewTimelineProps {
    conversationId: string
    contactName: string
    optOut: boolean
    className?: string
}

/**
 * Linha do tempo do Atendimento em modo SOMENTE LEITURA (ex.: card "Conversa" da ficha): mesmos
 * balões, formatação, mídia, divisores e tempo real, sem responder, reagir nem reenviar.
 */
export function ConversationPreviewTimeline({ conversationId, contactName, optOut, className }: ConversationPreviewTimelineProps) {
    const { userId } = usePermissions()
    const timeline = useConversationTimeline(conversationId)
    useConversationRealtime(conversationId)
    const [viewerId, setViewerId] = useState<string | null>(null)
    const visualMedia = useMemo(
        () => timeline.items.filter((item): item is MessageDto => item.kind === "message" && item.tipo === "media" && ["image", "video"].includes(item.conteudo.midia?.mediaType ?? "")),
        [timeline.items],
    )

    return (
        <div className={cn("flex min-h-0 flex-col overflow-hidden rounded-lg", className)}>
            <MessageTimeline
                compact
                items={timeline.items}
                conversationId={conversationId}
                contactName={contactName}
                currentUserId={userId ?? null}
                canInteract={false}
                canRetry={false}
                optOut={optOut}
                onOpenMedia={(message: MessageDto) => setViewerId(message.id)}
                isLoading={timeline.isLoading}
                isError={timeline.isError}
                onRetryLoad={() => void timeline.refetch()}
                hasOlder={timeline.hasNextPage}
                loadingOlder={timeline.isFetchingNextPage}
                onLoadOlder={() => void timeline.fetchNextPage()}
            />
            <MediaViewer conversationId={conversationId} items={visualMedia} openId={viewerId} onOpenChange={setViewerId} contactName={contactName} />
        </div>
    )
}
