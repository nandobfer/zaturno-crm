"use client"

import { AnimatePresence, motion } from "framer-motion"
import { cn } from "@/lib/utils"
import { WHATSAPP_WEB_STATE_LABELS, type WhatsAppWebConnection } from "@/features/whatsapp/evolution/constants"

const TONE: Record<WhatsAppWebConnection, { dot: string; text: string }> = {
    connected: { dot: "bg-success-bold", text: "text-success" },
    waiting: { dot: "bg-warning-bold animate-pulse", text: "text-warning" },
    disconnected: { dot: "bg-danger-bold", text: "text-danger" },
}

/** Estado da conexão da instância ("Conectada", "Aguardando leitura", "Desconectada"), com troca animada. */
export function InstanceStateBadge({ state, className }: { state: WhatsAppWebConnection; className?: string }) {
    return (
        <AnimatePresence mode="wait" initial={false}>
            <motion.span
                key={state}
                data-state={state}
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                transition={{ duration: 0.15 }}
                className={cn("inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs font-medium", TONE[state].text, className)}
            >
                <span className={cn("h-1.5 w-1.5 rounded-full", TONE[state].dot)} aria-hidden />
                {WHATSAPP_WEB_STATE_LABELS[state]}
            </motion.span>
        </AnimatePresence>
    )
}
