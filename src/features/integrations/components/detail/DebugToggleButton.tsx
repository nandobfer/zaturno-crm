"use client"

import { motion } from "framer-motion"
import { Bug } from "lucide-react"
import { Tooltip } from "@/components/zaturno/tooltip"
import { cn } from "@/lib/zaturno/utils"
import { DEBUG_DISABLED_REASON } from "../debug-reason"
import { Button } from "@/components/zaturno/button"
import { useIntegrationDebugToggle } from "./debug-toggle-context"

/**
 * Botão de debug do cabeçalho da integração: abre/fecha os logs (coluna a partir de `xl`, janela
 * abaixo). Com o modo debug desligado fica desabilitado, com o motivo. Fora do editor, nada.
 */
export function DebugToggleButton() {
    const debug = useIntegrationDebugToggle()
    if (!debug) return null
    const label = debug.open ? "Fechar logs de debug" : "Abrir logs de debug"
    const button = (
        <Button
            type="button"
            appearance="subtle"
            size="sm"
            className={cn("w-8 px-0 text-warning", debug.open && "bg-warning")}
            aria-label={label}
            aria-expanded={debug.available ? debug.open : undefined}
            aria-controls={debug.available && debug.open ? debug.panelId : undefined}
            onClick={debug.toggle}
            disabled={!debug.available}
        >
            <Bug className="size-4" aria-hidden />
        </Button>
    )
    return (
        <motion.div initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.15 }} className="shrink-0">
            {debug.available ? (
                <Tooltip content={label}>{button}</Tooltip>
            ) : (
                // Desabilitado não recebe foco nem mouse: a explicação fica num invólucro focável.
                <Tooltip content={DEBUG_DISABLED_REASON}>
                    <span className="inline-flex" tabIndex={0} aria-label={DEBUG_DISABLED_REASON}>
                        {button}
                    </span>
                </Tooltip>
            )}
        </motion.div>
    )
}
