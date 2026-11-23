"use client"

import { memo } from "react"
import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { AlertTriangle, CircleSlash, RotateCw, ShieldCheck } from "lucide-react"
import { Markdown } from "@/components/crm/markdown"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { groupAssistantParts } from "../../activity"
import { DEFAULT_ASSISTANT_AVATAR, type AssistantAvatarSettings } from "../../avatar"
import { friendlyError } from "../../friendly"
import type { AssistantMessageDto, AssistantPart } from "../../types"
import { AssistantActivityLine } from "./AssistantActivityLine"
import { AssistantAvatar } from "./AssistantAvatar"
import { AssistantFileCard } from "./AssistantFileCard"
import { AssistantStepCard } from "./AssistantStepCard"

const bubble = { initial: { opacity: 0, y: 8 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.2, ease: "easeOut" as const } }

/** Mensagem da pessoa (cópia do `UserMessage` do Agente Opex); a decisão de confirmação vira uma nota. */
export function UserMessage({ message }: { message: AssistantMessageDto }) {
    if (message.kind === "confirmation") {
        return (
            <motion.div {...bubble} className="flex justify-center pb-3">
                <span className="inline-flex max-w-[90%] items-center gap-1.5 rounded-full border bg-muted/40 px-3 py-1 text-[11px] text-muted-foreground" data-testid="assistant-confirmation-pill">
                    <ShieldCheck className="h-3 w-3 shrink-0 text-primary" aria-hidden />
                    <span className="truncate">{message.text}</span>
                </span>
            </motion.div>
        )
    }
    return (
        <motion.div {...bubble} className="flex flex-col items-end gap-1.5 pb-3">
            <div className="max-w-[85%] whitespace-pre-wrap break-words rounded-2xl rounded-br-sm border border-primary/30 bg-primary/15 px-3.5 py-2 text-sm text-foreground">{message.text}</div>
        </motion.div>
    )
}

interface AssistantMessageProps {
    parts: AssistantPart[]
    streaming?: boolean
    thinking?: boolean
    message?: AssistantMessageDto | null
    /** Avatar configurado na integração; sem ele (teste isolado), o padrão de fábrica. */
    avatar?: AssistantAvatarSettings
    onDecide?: (actionId: string, decision: "confirm" | "cancel") => void
    deciding?: boolean
    onRetry?: () => void
}

function AssistantMessageView({ parts, streaming, thinking, message, avatar = DEFAULT_ASSISTANT_AVATAR, onDecide, deciding, onRetry }: AssistantMessageProps) {
    const segments = groupAssistantParts(parts)
    const empty = segments.length === 0
    const lastKind = segments.at(-1)?.kind
    return (
        <motion.div {...bubble} className="flex pb-4" style={{ gap: avatar.gap }}>
            <AssistantAvatar avatar={avatar} />
            <div className="min-w-0 flex-1 space-y-2">
                {segments.map((segment, index) => {
                    const last = index === segments.length - 1
                    if (segment.kind === "text") return <StreamingText key={segment.key} text={segment.text} cursor={Boolean(streaming && last && !thinking)} />
                    if (segment.kind === "activity") return <AssistantActivityLine key={segment.key} steps={segment.steps} thinking={Boolean(streaming && thinking && last)} />
                    if (segment.kind === "file") return <AssistantFileCard key={segment.key} file={segment.file} />
                    return <AssistantStepCard key={segment.key} part={segment.step} onDecide={onDecide} deciding={deciding} />
                })}
                <AnimatePresence>{streaming && (empty || (thinking && lastKind !== "activity")) && <ThinkingIndicator key="thinking" />}</AnimatePresence>
                {message && message.status !== "complete" && <MessageNotice message={message} onRetry={onRetry} />}
            </div>
        </motion.div>
    )
}

export const AssistantMessage = memo(AssistantMessageView)

function StreamingText({ text, cursor }: { text: string; cursor: boolean }) {
    const reduceMotion = useReducedMotion() ?? false
    return (
        <div className="relative text-sm">
            <Markdown>{text}</Markdown>
            {cursor && <motion.span aria-hidden className="ml-0.5 inline-block h-4 w-[3px] translate-y-0.5 rounded-sm bg-primary align-middle" animate={reduceMotion ? undefined : { opacity: [1, 0.2, 1] }} transition={{ duration: 0.9, repeat: Infinity }} />}
        </div>
    )
}

function ThinkingIndicator() {
    const reduceMotion = useReducedMotion() ?? false
    return (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }} className="flex items-center gap-2 text-xs text-muted-foreground" role="status">
            <span className="flex gap-1" aria-hidden>
                {[0, 1, 2].map((dot) => (
                    <motion.span key={dot} className="h-1.5 w-1.5 rounded-full bg-primary" animate={reduceMotion ? undefined : { opacity: [0.25, 1, 0.25], y: [0, -2, 0] }} transition={{ duration: 1, repeat: Infinity, delay: dot * 0.15 }} />
                ))}
            </span>
            Pensando…
        </motion.div>
    )
}

/** Falha ou interrupção, em frase humana (sem modelo, tokens nem erro técnico), com "Tentar novamente". */
function MessageNotice({ message, onRetry }: { message: AssistantMessageDto; onRetry?: () => void }) {
    const error = message.status === "error"
    return (
        <div className={cn("flex flex-wrap items-center gap-2 rounded-md border px-2.5 py-1.5 text-xs", error ? "border-destructive/40 bg-destructive/10 text-destructive" : "bg-muted/40 text-muted-foreground")} role={error ? "alert" : undefined}>
            {error ? <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden /> : <CircleSlash className="h-3.5 w-3.5 shrink-0" aria-hidden />}
            <span className="min-w-0 flex-1 break-words">{friendlyError(message.errorCode ?? (error ? "generic" : "interrupted"))}</span>
            {onRetry && (
                <Button type="button" size="sm" variant="outline" className="h-6 gap-1 px-2 text-[11px]" onClick={onRetry}>
                    <RotateCw className="h-3 w-3" aria-hidden /> Tentar novamente
                </Button>
            )}
        </div>
    )
}
