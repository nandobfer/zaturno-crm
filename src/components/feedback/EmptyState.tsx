"use client"

import type { ReactNode } from "react"
import { motion } from "framer-motion"
import type { LucideIcon } from "lucide-react"
import { Inbox } from "lucide-react"
import { Button } from "@/components/zaturno/button"
import { fadeUp } from "@/components/motion/presets"
import { cn } from "@/lib/zaturno/utils"

interface EmptyStateProps {
    icon?: LucideIcon
    title: string
    /** Tag do título (padrão `p`); telas inteiras usam `h1`. */
    titleAs?: "p" | "h1" | "h2"
    description?: string
    actionLabel?: string
    onAction?: () => void
    children?: ReactNode
    /** Ex.: `py-8` para um vazio mais baixo dentro de um card. */
    className?: string
}

/** Estado vazio padrão (visual do `EmptyState` do DS, #191): ícone + texto pt-BR + ação opcional. */
export function EmptyState({ icon: Icon = Inbox, title, titleAs: Title = "p", description, actionLabel, onAction, children, className }: EmptyStateProps) {
    return (
        <motion.div
            variants={fadeUp}
            initial="hidden"
            animate="visible"
            className={cn("mx-auto flex max-w-[28rem] flex-col items-center justify-center gap-100 px-300 py-600 text-center", className)}
        >
            <Icon className="size-icon-lg text-icon-subtle" aria-hidden />
            <Title className="text-heading-small text-default">{title}</Title>
            {description && <p className="text-body text-subtle">{description}</p>}
            {actionLabel && onAction && (
                <Button size="sm" onClick={onAction} className="mt-100">
                    {actionLabel}
                </Button>
            )}
            {children}
        </motion.div>
    )
}
