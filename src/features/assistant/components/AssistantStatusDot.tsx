"use client"

import { motion, useReducedMotion } from "framer-motion"
import { cn } from "@/lib/utils"
import type { AssistantSessionStatus } from "../types"

export const ASSISTANT_STATUS_LABELS: Record<AssistantSessionStatus, string> = {
    idle: "Ociosa",
    running: "Respondendo",
    awaiting_confirmation: "Aguardando sua confirmação",
    error: "Com erro",
}

/** Ponto de situação da conversa (cópia do `OpexStatusDot`). */
export function AssistantStatusDot({ status }: { status: AssistantSessionStatus }) {
    const reduceMotion = useReducedMotion() ?? false
    return (
        <span className="relative flex h-2 w-2 shrink-0" title={ASSISTANT_STATUS_LABELS[status]} aria-label={ASSISTANT_STATUS_LABELS[status]} role="img">
            {status === "running" && !reduceMotion && <motion.span className="absolute inset-0 rounded-full bg-primary" animate={{ opacity: [0.7, 0], scale: [1, 2.2] }} transition={{ duration: 1.4, repeat: Infinity }} aria-hidden />}
            <span className={cn("relative h-2 w-2 rounded-full", status === "running" ? "bg-primary" : status === "awaiting_confirmation" ? "bg-amber-500" : status === "error" ? "bg-destructive" : "bg-muted-foreground/40")} />
        </span>
    )
}
