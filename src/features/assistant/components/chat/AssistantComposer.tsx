"use client"

import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { ArrowUp, Square } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { ASSISTANT_MESSAGE_MAX } from "../../constants"

interface AssistantComposerProps {
    displayName: string
    onSend: (text: string) => void
    onStop: () => void
    running: boolean
    disabledReason?: string | null
}

const MAX_HEIGHT = 180

/** Campo do chat (cópia do `OpexComposer`, sem anexos): Enter envia, Shift+Enter quebra linha; Parar enquanto responde. */
export function AssistantComposer({ displayName, onSend, onStop, running, disabledReason }: AssistantComposerProps) {
    const [text, setText] = useState("")
    const textareaRef = useRef<HTMLTextAreaElement>(null)

    useEffect(() => {
        textareaRef.current?.focus({ preventScroll: true })
    }, [])

    useLayoutEffect(() => {
        const element = textareaRef.current
        if (!element) return
        element.style.height = "auto"
        element.style.height = `${Math.min(element.scrollHeight, MAX_HEIGHT)}px`
    }, [text])

    const blocked = Boolean(disabledReason)
    const canSend = !blocked && !running && text.trim().length > 0

    const submit = () => {
        if (!canSend) return
        onSend(text.trim())
        setText("")
    }

    const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
        if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
            event.preventDefault()
            submit()
        }
    }

    return (
        <div className="border-t bg-background/60 px-3 pb-3 pt-2.5">
            <div className={cn("flex items-end gap-2 rounded-xl border bg-card px-3 py-2 shadow-sm transition-colors focus-within:border-primary/60", blocked && "opacity-70")}>
                <textarea
                    ref={textareaRef}
                    rows={1}
                    value={text}
                    onChange={(event) => setText(event.target.value.slice(0, ASSISTANT_MESSAGE_MAX))}
                    maxLength={ASSISTANT_MESSAGE_MAX}
                    disabled={blocked}
                    onKeyDown={onKeyDown}
                    placeholder={blocked ? (disabledReason ?? "") : `Peça algo ao ${displayName}…`}
                    aria-label={`Mensagem para o ${displayName}`}
                    className="max-h-[180px] min-h-[24px] flex-1 resize-none border-0 bg-transparent p-0 text-sm outline-none placeholder:text-muted-foreground"
                />
                <AnimatePresence mode="wait" initial={false}>
                    {running ? (
                        <motion.span key="stop" initial={{ opacity: 0, scale: 0.7 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.7 }} transition={{ duration: 0.15 }}>
                            <Button type="button" size="icon" variant="secondary" className="h-8 w-8 rounded-full" onClick={onStop} aria-label="Parar resposta" title="Parar resposta">
                                <Square className="h-3.5 w-3.5 fill-current" aria-hidden />
                            </Button>
                        </motion.span>
                    ) : (
                        <motion.span key="send" initial={{ opacity: 0, scale: 0.7 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.7 }} transition={{ duration: 0.15 }}>
                            <Button type="button" size="icon" className="h-8 w-8 rounded-full" onClick={submit} disabled={!canSend} aria-label="Enviar mensagem" title="Enviar (Enter)">
                                <ArrowUp className="h-4 w-4" aria-hidden />
                            </Button>
                        </motion.span>
                    )}
                </AnimatePresence>
            </div>
            <p className="mt-1.5 px-1 text-[10px] text-muted-foreground/70">Enter envia · Shift+Enter quebra linha · ações que não podem ser desfeitas pedem sua confirmação</p>
        </div>
    )
}
