"use client"

import { useState } from "react"
import { SendHorizontal } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"

/** Campo do rodapé do guia (ZC-24): a mensagem vai ao agente com o guia e o passo à vista. */
export function GuideComposer({ agentName, disabledReason, onSend }: { agentName: string; disabledReason: string | null; onSend: (text: string) => void }) {
    const [text, setText] = useState("")
    const send = () => {
        const value = text.trim()
        if (!value || disabledReason) return
        setText("")
        onSend(value)
    }
    return (
        <form
            noValidate
            className="flex items-center gap-1.5 border-t bg-muted/30 px-3 py-2"
            onSubmit={(event) => {
                event.preventDefault()
                send()
            }}
        >
            <Input
                value={text}
                onChange={(event) => setText(event.target.value)}
                placeholder={disabledReason ?? `Pergunte para ${agentName}`}
                aria-label={`Mensagem para ${agentName}`}
                disabled={Boolean(disabledReason)}
                maxLength={2000}
                className="h-8 text-sm"
            />
            <Button type="submit" size="icon" className="h-8 w-8 shrink-0" aria-label="Enviar" disabled={Boolean(disabledReason) || !text.trim()}>
                <SendHorizontal className="h-4 w-4" aria-hidden />
            </Button>
        </form>
    )
}
