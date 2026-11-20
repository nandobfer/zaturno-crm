"use client"

import { motion } from "framer-motion"
import { Button } from "@/components/zaturno/button"
import { Icon } from "@/components/zaturno/icons/icon"
import { fadeUp } from "@/components/motion/presets"

interface ErrorStateProps {
    title?: string
    description?: string
    onRetry?: () => void
    /** Texto do botão (padrão "Tentar novamente"). */
    retryLabel?: string
}

/** Estado de erro padrão (visual do `EmptyState` de falha do DS, #191), com "Tentar novamente". */
export function ErrorState({
    title = "Não foi possível carregar os dados",
    description = "Verifique sua conexão e tente novamente.",
    onRetry,
    retryLabel = "Tentar novamente",
}: ErrorStateProps) {
    return (
        <motion.div
            variants={fadeUp}
            initial="hidden"
            animate="visible"
            role="alert"
            className="mx-auto flex max-w-[28rem] flex-col items-center justify-center gap-100 px-300 py-600 text-center"
        >
            <Icon name="triangle-alert" size="lg" className="text-icon-danger" />
            <p className="text-heading-small text-default">{title}</p>
            <p className="text-body text-subtle">{description}</p>
            {onRetry && (
                <Button size="sm" iconBefore="rotate-ccw" onClick={onRetry} className="mt-100">
                    {retryLabel}
                </Button>
            )}
        </motion.div>
    )
}
