"use client"

import { motion } from "framer-motion"
import { Bot } from "lucide-react"
import { ASSISTANT_SUGGESTIONS } from "../../constants"

/** Conversa vazia (cópia do `OpexEmptyChat`): saudação e sugestões que viram a primeira mensagem. */
export function AssistantEmptyChat({ displayName, onPick, disabled }: { displayName: string; onPick: (text: string) => void; disabled?: boolean }) {
    return (
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }} className="flex flex-1 flex-col items-center justify-center gap-4 px-6 text-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/15 text-primary ring-1 ring-primary/30" aria-hidden>
                <Bot className="h-6 w-6" />
            </span>
            <div className="space-y-1">
                <p className="text-base font-semibold">Como posso ajudar?</p>
                <p className="text-sm text-muted-foreground">O {displayName} consulta e opera o CRM com as mesmas permissões que você tem.</p>
            </div>
            <div className="flex flex-wrap justify-center gap-2">
                {ASSISTANT_SUGGESTIONS.map((suggestion) => (
                    <button
                        key={suggestion}
                        type="button"
                        disabled={disabled}
                        onClick={() => onPick(suggestion)}
                        className="rounded-full border bg-card px-3 py-1.5 text-xs text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70 disabled:opacity-50"
                    >
                        {suggestion}
                    </button>
                ))}
            </div>
        </motion.div>
    )
}
