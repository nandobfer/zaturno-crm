"use client"

import { motion, useReducedMotion } from "framer-motion"
import { Link2, UserX } from "lucide-react"
import { Button } from "@/components/ui/button"

/** Aviso de contato não identificado com a ação de vincular a um cliente. */
export function UnidentifiedContactBanner({ canLink, onLink }: { canLink: boolean; onLink: () => void }) {
    const reduceMotion = useReducedMotion()
    return (
        <motion.div
            initial={{ opacity: 0, y: reduceMotion ? 0 : -6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2 }}
            role="status"
            className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--crm-border-warning)] bg-warning px-4 py-2 text-xs text-warning"
        >
            <span className="flex items-center gap-2">
                <UserX className="h-4 w-4 shrink-0" aria-hidden />
                Contato não identificado: este número não pertence a nenhum cliente. Até o vínculo, ele não entra em campanhas.
            </span>
            {canLink && (
                <Button size="sm" variant="outline" onClick={onLink} className="h-7 border-[var(--crm-border-warning)] bg-surface-raised">
                    <Link2 aria-hidden /> Vincular a cliente
                </Button>
            )}
        </motion.div>
    )
}
