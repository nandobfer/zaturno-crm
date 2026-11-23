"use client"

import { createPortal } from "react-dom"
import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { ArrowDown, ArrowUp } from "lucide-react"
import { GUIDE_OVERLAY_ATTRIBUTE } from "./resolve-target"
import type { HighlightItem } from "./useHighlightTargets"

const PAD = 6

/**
 * Camada do realce (ZC-24): contorno na cor da marca, brilho e pulso discreto NO PRÓPRIO elemento, com a ordem ("1",
 * "2") quando há vários. Não há máscara nem fundo: a camada é transparente e `pointer-events: none`, então a tela
 * continua com aparência e comportamento normais (clique, rolagem, foco). Alvo fora da vista ganha uma seta na borda
 * indicando a direção. Movimento reduzido: sem pulso nem transição.
 */
export function HighlightLayer({ items, testId = "highlight-layer" }: { items: readonly HighlightItem[]; testId?: string }) {
    const reduceMotion = useReducedMotion() ?? false
    if (typeof document === "undefined") return null
    const shown = items.filter((item) => item.rect)
    const numbered = shown.length > 1
    const viewport = typeof window === "undefined" ? 0 : window.innerHeight
    // A seta fica fora do contorno animado: assim ela não depende de o contorno estar sem `transform`.
    const offscreen = shown
        .map((item) => ({ item, above: item.rect!.top + item.rect!.height < 0, below: item.rect!.top > viewport }))
        .find((entry) => entry.above || entry.below)
    return createPortal(
        <div data-testid={testId} aria-hidden {...{ [GUIDE_OVERLAY_ATTRIBUTE]: "" }} className="pointer-events-none fixed inset-0 z-popover" style={{ pointerEvents: "none" }}>
            <AnimatePresence>
                {shown.map((item) => {
                    const rect = item.rect!
                    return (
                        <motion.div
                            key={`${item.id}-${item.state}`}
                            data-testid="highlight-ring"
                            data-target={item.id}
                            data-state={item.state}
                            initial={{ opacity: 0, scale: reduceMotion ? 1 : 0.96 }}
                            animate={{ opacity: 1, scale: 1 }}
                            exit={{ opacity: 0 }}
                            transition={{ duration: reduceMotion ? 0 : 0.2, ease: "easeOut" }}
                            className="pointer-events-none fixed"
                            style={{ top: rect.top - PAD, left: rect.left - PAD, width: rect.width + PAD * 2, height: rect.height + PAD * 2 }}
                        >
                            <span className="absolute inset-0 rounded-lg border-2 border-primary shadow-[0_0_0_4px_color-mix(in_oklab,var(--primary)_25%,transparent),0_0_24px_color-mix(in_oklab,var(--primary)_45%,transparent)]" />
                            {!reduceMotion && (
                                <motion.span
                                    className="absolute inset-0 rounded-lg border-2 border-primary"
                                    initial={{ opacity: 0.6, scale: 1 }}
                                    animate={{ opacity: [0.6, 0], scale: [1, 1.06] }}
                                    transition={{ duration: 1.8, repeat: Infinity, ease: "easeOut" }}
                                />
                            )}
                            {(numbered || item.state === "opener") && (
                                <span className="absolute -left-2 -top-2 flex h-5 min-w-5 items-center justify-center gap-1 rounded-full bg-primary px-1.5 text-[11px] font-semibold text-primary-foreground shadow">
                                    {numbered && item.order}
                                    {item.state === "opener" && <span>Abra aqui</span>}
                                </span>
                            )}
                        </motion.div>
                    )
                })}
            </AnimatePresence>
            {offscreen && (
                <span
                    data-testid="highlight-direction"
                    className="fixed left-1/2 flex -translate-x-1/2 items-center gap-1 rounded-full bg-primary px-2 py-1 text-xs font-medium text-primary-foreground shadow-lg"
                    style={offscreen.above ? { top: 12 } : { bottom: 12 }}
                >
                    {offscreen.above ? <ArrowUp className="h-3.5 w-3.5" /> : <ArrowDown className="h-3.5 w-3.5" />}
                    {numbered ? `Item ${offscreen.item.order}` : "Role até o destaque"}
                </span>
            )}
        </div>,
        document.body,
    )
}
