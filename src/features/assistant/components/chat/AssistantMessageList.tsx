"use client"

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { ArrowDown } from "lucide-react"
import { Button } from "@/components/ui/button"
import { VirtualStack } from "@/components/crm/virtual-stack"
import type { AssistantAvatarSettings } from "../../avatar"
import type { AssistantLiveMessage, AssistantMessageDto } from "../../types"
import { AssistantMessage, UserMessage } from "./AssistantMessageItem"

export type ChatItem = { kind: "message"; message: AssistantMessageDto } | { kind: "live"; live: AssistantLiveMessage }

/**
 * Junta as mensagens gravadas, a da pessoa ainda otimista e a resposta ao vivo. O otimista sai assim que a gravada
 * com o mesmo `clientMessageId` chega (pelo tempo real ou pela linha `user-message`), em qualquer ordem.
 */
export function buildChatItems(messages: readonly AssistantMessageDto[], pendingUser: AssistantMessageDto | null, live: AssistantLiveMessage | null): ChatItem[] {
    const items: ChatItem[] = messages.map((message) => ({ kind: "message", message }))
    const known = new Set(messages.map((message) => message.id))
    const saved = pendingUser?.clientMessageId ? messages.some((message) => message.clientMessageId === pendingUser.clientMessageId) : false
    if (pendingUser && !saved) items.push({ kind: "message", message: pendingUser })
    if (live && !known.has(live.id)) items.push({ kind: "live", live })
    return items
}

/** Mensagem da pessoa: chave pelo `clientMessageId`, para a troca do otimista pela gravada não remontar o balão. */
export const keyOf = (item: ChatItem) => (item.kind === "live" ? item.live.id : item.message.role === "user" && item.message.clientMessageId ? item.message.clientMessageId : item.message.id)
const NEAR_BOTTOM_PX = 80

interface AssistantMessageListProps {
    displayName: string
    avatar: AssistantAvatarSettings
    items: ChatItem[]
    onDecide: (actionId: string, decision: "confirm" | "cancel") => void
    busy: boolean
    onRetry: (text: string) => void
}

/** Conversa com rolagem que acompanha o fim enquanto a pessoa não sobe; "Ir para o fim" (cópia do `OpexMessageList`). */
export function AssistantMessageList({ displayName, avatar, items, onDecide, busy, onRetry }: AssistantMessageListProps) {
    const scrollRef = useRef<HTMLDivElement>(null)
    const stickRef = useRef(true)
    const [showJump, setShowJump] = useState(false)

    const scrollToEnd = useCallback((behavior: ScrollBehavior = "auto") => {
        const element = scrollRef.current
        if (element) element.scrollTo?.({ top: element.scrollHeight, behavior })
    }, [])

    const onScroll = () => {
        const element = scrollRef.current
        if (!element) return
        const near = element.scrollHeight - element.scrollTop - element.clientHeight < NEAR_BOTTOM_PX
        stickRef.current = near
        setShowJump(!near)
    }

    const last = items.at(-1)
    const signature = `${items.length}:${last?.kind === "live" ? last.live.parts.length + JSON.stringify(last.live.parts.at(-1) ?? "").length : (last?.message.id ?? "")}`
    useLayoutEffect(() => {
        if (stickRef.current) scrollToEnd()
    }, [signature, scrollToEnd])
    useEffect(() => scrollToEnd(), [scrollToEnd])

    const lastAssistant = items.findLastIndex((item) => item.kind === "message" && item.message.role === "assistant")
    const retryText = (index: number): string | null => {
        for (let cursor = index - 1; cursor >= 0; cursor--) {
            const item = items[cursor]!
            if (item.kind === "message" && item.message.role === "user") return item.message.kind === "message" ? item.message.text : null
        }
        return null
    }

    const renderItem = (index: number) => {
        const item = items[index]!
        if (item.kind === "live") return <AssistantMessage parts={item.live.parts} streaming thinking={item.live.thinking} avatar={avatar} onDecide={onDecide} deciding={busy} />
        const message = item.message
        if (message.role === "user") return <UserMessage message={message} />
        const text = index === lastAssistant && message.status !== "complete" && !busy ? retryText(index) : null
        return <AssistantMessage parts={message.parts} message={message} avatar={avatar} onDecide={onDecide} deciding={busy} onRetry={text ? () => onRetry(text) : undefined} />
    }

    return (
        <div className="relative min-h-0 flex-1">
            <div ref={scrollRef} onScroll={onScroll} className="h-full overflow-y-auto px-4 pb-2 pt-4" role="log" aria-live="polite" aria-label={`Conversa com o ${displayName}`}>
                <VirtualStack count={items.length} scrollRef={scrollRef} estimateSize={140} getKey={(index) => keyOf(items[index]!)} renderItem={renderItem} />
            </div>
            <AnimatePresence>
                {showJump && (
                    <motion.div key="jump" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 8 }} transition={{ duration: 0.15 }} className="absolute bottom-3 left-1/2 -translate-x-1/2">
                        <Button
                            type="button"
                            size="sm"
                            variant="secondary"
                            className="h-7 gap-1.5 rounded-full shadow-md"
                            onClick={() => {
                                stickRef.current = true
                                scrollToEnd("smooth")
                            }}
                        >
                            <ArrowDown className="h-3.5 w-3.5" aria-hidden /> Ir para o fim
                        </Button>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    )
}
