"use client"

import { motion } from "framer-motion"
import { cn } from "@/lib/utils"
import { ASSISTANT_DEFAULT_FAB_COLOR, ASSISTANT_SUGGESTIONS } from "../../constants"
import { useAssistantStatus } from "../../hooks/useAssistantSessions"
import { AssistantMark } from "../AssistantMark"
import { ASSISTANT_FAB_DISC_CLASS } from "../fab-color"

/**
 * Conversa vazia (cópia do `OpexEmptyChat`): saudação e sugestões que viram a primeira mensagem. A marca fica num
 * disco com a mesma cor do FAB (miniatura do botão).
 */
export function AssistantEmptyChat({ displayName, onPick, disabled }: { displayName: string; onPick: (text: string) => void; disabled?: boolean }) {
    const fabColor = useAssistantStatus().data?.fabColor ?? ASSISTANT_DEFAULT_FAB_COLOR
    return (
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }} className="flex flex-1 flex-col items-center justify-center gap-4 px-6 text-center">
            <span data-testid="assistant-empty-disc" data-color={fabColor} className={cn("flex h-16 w-16 items-center justify-center rounded-full shadow-lg ring-1 ring-inset", ASSISTANT_FAB_DISC_CLASS[fabColor])} aria-hidden>
                <AssistantMark />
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
