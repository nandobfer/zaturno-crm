"use client"

import { useState, type ReactElement } from "react"
import { Popover as PopoverPrimitive } from "radix-ui"
import { Dialog as DialogPrimitive } from "radix-ui"
import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { VisuallyHidden } from "@/components/ui/visually-hidden"
import { maximizedPanelOffsets, type FabPosition } from "../fab-position"
import { AssistantPanel } from "./AssistantPanel"

interface AssistantSurfaceProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    /** `null` = largura ainda desconhecida (hidratação): só o botão. */
    mobile: boolean | null
    trigger: ReactElement
    /** Posição do FAB (canto inferior direito): o painel expandido calcula os deslocamentos a partir dela. */
    fabPosition: FabPosition
    displayName: string
    canConfigure: boolean
    slug: string | null
    unavailableReason: string | null
}

/**
 * Onde o chat abre (cópia do `OpexFab` do Agente Opex do dndicas): no desktop, popover ancorado no FAB (720×680,
 * "Expandir" ocupa a janela com 24 px de folga e cobre o FAB), com tamanho animado em mola; no celular, tela cheia
 * (Dialog), sem expandir. Sem expandir, o painel nunca passa da janela (altura/largura limitadas ao espaço que o
 * Radix mede a partir do FAB, que pode ter sido arrastado para o meio da tela).
 * Camada `modal`: confirmações abertas de dentro do chat ficam por cima.
 */
const MAXIMIZED_MARGIN = 24

export function AssistantSurface({ open, onOpenChange, mobile, trigger, fabPosition, displayName, canConfigure, slug, unavailableReason }: AssistantSurfaceProps) {
    const reduceMotion = useReducedMotion() ?? false
    const [maximized, setMaximized] = useState(false)
    const panel = (isMobile: boolean) => (
        <AssistantPanel
            displayName={displayName}
            canConfigure={canConfigure}
            slug={slug}
            unavailableReason={unavailableReason}
            maximized={isMobile || maximized}
            onToggleMaximize={isMobile ? undefined : () => setMaximized((value) => !value)}
            onClose={() => onOpenChange(false)}
        />
    )

    if (mobile) {
        return (
            <>
                {trigger}
                <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
                    <AnimatePresence>
                        {open && (
                            <DialogPrimitive.Portal forceMount>
                                <DialogPrimitive.Content forceMount asChild onOpenAutoFocus={(event) => event.preventDefault()} aria-describedby={undefined}>
                                    <motion.div initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 24 }} transition={reduceMotion ? { duration: 0 } : { duration: 0.22 }} className="fixed inset-0 z-modal flex flex-col bg-popover safe-area" data-testid="assistant-panel" data-assistant-surface="">
                                        <VisuallyHidden>
                                            <DialogPrimitive.Title>{displayName}</DialogPrimitive.Title>
                                        </VisuallyHidden>
                                        {panel(true)}
                                    </motion.div>
                                </DialogPrimitive.Content>
                            </DialogPrimitive.Portal>
                        )}
                    </AnimatePresence>
                </DialogPrimitive.Root>
            </>
        )
    }

    const width = maximized ? "calc(100vw - 48px)" : "min(720px, calc(100vw - 48px))"
    const height = maximized ? "calc(100vh - 48px)" : "min(680px, calc(100vh - 120px))"
    // Expandido: a posição vem dos deslocamentos (sem o colisor, que inverteria/deslocaria um painel que já cabe).
    const placement = maximized ? { ...maximizedPanelOffsets(fabPosition, MAXIMIZED_MARGIN), avoidCollisions: false } : { sideOffset: 12, alignOffset: 0, avoidCollisions: true }
    return (
        <PopoverPrimitive.Root open={open} onOpenChange={onOpenChange}>
            <PopoverPrimitive.Anchor asChild>{trigger}</PopoverPrimitive.Anchor>
            <AnimatePresence>
                {open && mobile === false && (
                    <PopoverPrimitive.Portal forceMount>
                        <PopoverPrimitive.Content
                            forceMount
                            asChild
                            side="top"
                            align="end"
                            sideOffset={placement.sideOffset}
                            alignOffset={placement.alignOffset}
                            avoidCollisions={placement.avoidCollisions}
                            collisionPadding={12}
                            onOpenAutoFocus={(event) => event.preventDefault()}
                            onInteractOutside={(event) => {
                                // Clique no próprio FAB alterna; diálogos abertos de dentro do chat não fecham o chat.
                                const target = event.target as HTMLElement | null
                                if (target?.closest('[data-testid="assistant-fab"],[role="alertdialog"],[role="dialog"]')) event.preventDefault()
                            }}
                            role="dialog"
                            aria-label={displayName}
                        >
                            <motion.div
                                initial={{ opacity: 0, scale: 0.92, y: 12 }}
                                animate={{ opacity: 1, scale: 1, y: 0, width, height }}
                                exit={{ opacity: 0, scale: 0.92, y: 12 }}
                                transition={reduceMotion ? { duration: 0 } : { type: "spring", stiffness: 380, damping: 32 }}
                                style={{
                                    transformOrigin: "var(--radix-popover-content-transform-origin)",
                                    ...(maximized ? {} : { maxHeight: "var(--radix-popover-content-available-height)", maxWidth: "var(--radix-popover-content-available-width)" }),
                                }}
                                data-maximized={maximized ? "true" : undefined}
                                className="z-modal flex flex-col overflow-hidden rounded-xl border bg-popover text-popover-foreground shadow-2xl shadow-primary/10"
                                data-testid="assistant-panel"
                                data-assistant-surface=""
                            >
                                {panel(false)}
                            </motion.div>
                        </PopoverPrimitive.Content>
                    </PopoverPrimitive.Portal>
                )}
            </AnimatePresence>
        </PopoverPrimitive.Root>
    )
}
