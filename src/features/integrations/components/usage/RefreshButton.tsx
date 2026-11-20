"use client"

import { motion, useReducedMotion } from "framer-motion"
import { RefreshCw } from "lucide-react"
import { Button } from "@/components/zaturno/button"

/** "Atualizar" das abas Consumo, com o ícone girando enquanto a consulta roda. */
export function RefreshButton({ fetching, disabled, onClick, label = "Atualizar" }: { fetching: boolean; disabled?: boolean; onClick: () => void; label?: string }) {
    const reducedMotion = useReducedMotion()
    return (
        <Button type="button" size="sm" disabled={fetching || disabled} onClick={onClick}>
            <motion.span
                className="inline-flex"
                animate={{ rotate: fetching && !reducedMotion ? 360 : 0 }}
                transition={fetching && !reducedMotion ? { repeat: Infinity, duration: 0.9, ease: "linear" } : { duration: 0 }}
            >
                <RefreshCw className="size-4" aria-hidden />
            </motion.span>
            {label}
        </Button>
    )
}
