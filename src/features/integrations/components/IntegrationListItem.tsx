"use client"

import { useId } from "react"
import { motion } from "framer-motion"
import { ChevronRight } from "lucide-react"
import { Tag } from "@/components/zaturno/tag"
import { TableAction } from "@/features/cadastros/components/TableAction"
import { DEBUG_DISABLED_REASON } from "./debug-reason"
import { EnvironmentBadge, IntegrationStatusDot } from "./IntegrationBadges"
import type { IntegrationListItemDto } from "../types"

export const LIST_ITEM_VARIANTS = { hidden: { opacity: 0, y: 6 }, visible: { opacity: 1, y: 0 } }
export const LIST_ITEM_TRANSITION = { duration: 0.25, ease: "easeOut" } as const

interface IntegrationListItemProps {
    integration: IntegrationListItemDto
    onOpen: () => void
    onTest: () => void
    onDebug: () => void
}

/**
 * Linha da lista de integrações: o item inteiro é um botão nativo (camada `absolute inset-0`) que abre
 * a página da integração. A bolinha de status (dica com o resultado) e os botões Testar/Debug ficam
 * numa camada acima, fora do botão: nada fica aninhado e clicar neles não navega.
 */
export function IntegrationListItem({ integration, onOpen, onTest, onDebug }: IntegrationListItemProps) {
    const descriptionId = useId()
    return (
        <motion.li
            variants={LIST_ITEM_VARIANTS}
            transition={LIST_ITEM_TRANSITION}
            className="group relative flex items-center gap-3 px-3 py-3 transition-colors hover:bg-muted/50 focus-within:bg-muted/50"
        >
            <button
                type="button"
                aria-label={`Abrir ${integration.name}`}
                aria-describedby={descriptionId}
                onClick={onOpen}
                className="absolute inset-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
            />
            {/* Clicar na bolinha também abre; ela segue acima do botão para manter a dica do status. */}
            <span className="relative z-10 inline-flex shrink-0 cursor-pointer" onClick={onOpen}>
                <IntegrationStatusDot health={integration.health} />
            </span>
            <span className="pointer-events-none flex min-w-0 flex-1 items-center gap-3">
                <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2 font-medium">
                        {integration.name}
                        <EnvironmentBadge environment={integration.environment} />
                        {!integration.configured && <Tag>Não configurado</Tag>}
                    </span>
                    <span id={descriptionId} className="block break-words text-xs text-muted-foreground sm:truncate">
                        {integration.description}
                    </span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" aria-hidden />
            </span>
            <div
                className="relative z-10 flex shrink-0 items-center gap-1"
                onClick={(event) => event.stopPropagation()}
                onKeyDown={(event) => event.stopPropagation()}
            >
                <TableAction type="test" onClick={onTest} />
                <TableAction type="debug" onClick={onDebug} disabled={!integration.debugMode} disabledReason={DEBUG_DISABLED_REASON} />
            </div>
        </motion.li>
    )
}
