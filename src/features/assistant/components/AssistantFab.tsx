"use client"

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react"
import { usePathname } from "next/navigation"
import { motion, useMotionValue, useReducedMotion, type MotionStyle } from "framer-motion"
import { companySlugOfPath } from "@/features/users/hooks/useCurrentUser"
import { useMediaQuery } from "@/hooks/useMediaQuery"
import { cn } from "@/lib/utils"
import { ASSISTANT_DEFAULT_FAB_COLOR, ASSISTANT_FAB_DRAG_THRESHOLD, ASSISTANT_FAB_KEY_STEP, ASSISTANT_MOBILE_MAX, isAssistantShortcut, type AssistantFabColor } from "../constants"
import { moveFabByKey, positionFromRect } from "../fab-position"
import { useAssistantRealtime, useAssistantSessions, useAssistantStatus } from "../hooks/useAssistantSessions"
import { useAssistantAppearanceRealtime } from "../hooks/useAssistantAppearanceRealtime"
import { useFabPosition } from "../hooks/useFabPosition"
import { AssistantMark } from "./AssistantMark"
import { AssistantSurface } from "./AssistantSurface"
import { ASSISTANT_FAB_DISC_CLASS, ASSISTANT_FAB_RING_CLASS } from "./fab-color"
import { useAssistantUi } from "./AssistantUiProvider"

/**
 * FAB do Agente Assistente (ZC-20), em todas as áreas logadas (montado no `AppShell`). Nasce no canto inferior
 * direito e é ARRASTÁVEL com mola suave (Framer Motion, sem mola com movimento reduzido); a posição fica neste
 * navegador e nunca sai da janela. Setas movem pelo teclado; Enter/Espaço ou Ctrl/⌘+Shift+A abrem o chat.
 * Mostra o Ícone transparente da integração Tema sobre o fundo configurado (preto ou cor primária, em
 * Integrações › IA › Agente Assistente), com halo pulsando na cor primária e o planeta
 * "orbitando" em repouso (só transform/opacity; nada disso com movimento reduzido).
 * Camada `sticky`: abaixo do menu lateral, dos diálogos e dos popovers.
 */

const FAB_VARIANTS = { rest: { scale: 1 }, hover: { scale: 1.04 }, tap: { scale: 0.96 }, drag: { scale: 1.08 } }
const GLOW_VARIANTS = { rest: { opacity: 0 }, hover: { opacity: 0.55 }, tap: { opacity: 0.55 }, drag: { opacity: 0.85 } }
/**
 * App instalado (ZC-49): a posição salva (`--fab-right`/`--fab-bottom`) nunca fica a menos de `ASSISTANT_FAB_MARGIN`
 * (16px) do notch ou da barra de gestos, e a área de arrasto respeita o mesmo limite. Fora do app instalado, os
 * recuos valem 0 e vale a posição salva. O `max()` não soma o recuo: medir o botão depois do arrasto devolve a
 * mesma posição, sem deslocar a cada arrasto.
 */
export const FAB_SAFE_POSITION_CLASS =
    "right-[max(var(--fab-right),calc(env(safe-area-inset-right,0px)+16px))] bottom-[max(var(--fab-bottom),calc(env(safe-area-inset-bottom,0px)+16px))]"
export const FAB_SAFE_BOUNDS_CLASS =
    "top-[calc(env(safe-area-inset-top,0px)+16px)] right-[calc(env(safe-area-inset-right,0px)+16px)] bottom-[calc(env(safe-area-inset-bottom,0px)+16px)] left-[calc(env(safe-area-inset-left,0px)+16px)]"
export function AssistantFab() {
    const status = useAssistantStatus()
    useAssistantAppearanceRealtime()
    const visible = Boolean(status.data && (status.data.available || status.data.canConfigure))
    if (!visible || !status.data) return null
    return <AssistantFabButton displayName={status.data.displayName} fabColor={status.data.fabColor ?? ASSISTANT_DEFAULT_FAB_COLOR} canConfigure={status.data.canConfigure} available={status.data.available} />
}

function AssistantFabButton({ displayName, fabColor, canConfigure, available }: { displayName: string; fabColor: AssistantFabColor; canConfigure: boolean; available: boolean }) {
    const reduceMotion = useReducedMotion() ?? false
    const mobile = useMediaQuery(`(max-width: ${ASSISTANT_MOBILE_MAX - 1}px)`)
    const slug = companySlugOfPath(usePathname())
    const [position, setPosition] = useFabPosition()
    // Estado compartilhado com o guia e o realce (ZC-24); sem o provider (teste isolado), local como antes.
    const ui = useAssistantUi()
    const [localOpen, setLocalOpen] = useState(false)
    const open = ui ? ui.chatOpen : localOpen
    const setOpen = ui ? ui.setChatOpen : setLocalOpen
    const x = useMotionValue(0)
    const y = useMotionValue(0)
    const buttonRef = useRef<HTMLButtonElement>(null)
    const boundsRef = useRef<HTMLDivElement>(null)
    const pointerStart = useRef<{ x: number; y: number } | null>(null)
    const dragged = useRef(false)
    const sessions = useAssistantSessions(open)
    useAssistantRealtime()
    const busy = (sessions.data ?? []).some((session) => session.status === "running" || session.status === "awaiting_confirmation")

    useEffect(() => {
        const onKey = (event: globalThis.KeyboardEvent) => {
            if (!isAssistantShortcut(event)) return
            event.preventDefault()
            setOpen((value) => !value)
        }
        window.addEventListener("keydown", onKey)
        return () => window.removeEventListener("keydown", onKey)
    }, [setOpen])

    const onPointerDown = (event: PointerEvent<HTMLButtonElement>) => {
        pointerStart.current = { x: event.clientX, y: event.clientY }
        dragged.current = false
    }
    const onPointerMove = (event: PointerEvent<HTMLButtonElement>) => {
        const start = pointerStart.current
        if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > ASSISTANT_FAB_DRAG_THRESHOLD) dragged.current = true
    }
    const onDragEnd = () => {
        const rect = buttonRef.current?.getBoundingClientRect()
        if (!rect) return
        // O deslocamento do arraste vira a nova posição (canto inferior direito); o x/y volta a 0 no mesmo quadro.
        setPosition(positionFromRect(rect, { width: window.innerWidth, height: window.innerHeight }))
        x.set(0)
        y.set(0)
    }
    const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
        const next = moveFabByKey(position, event.key, ASSISTANT_FAB_KEY_STEP, { width: window.innerWidth, height: window.innerHeight })
        if (!next) return
        event.preventDefault()
        setPosition(next)
    }

    const trigger = (
        <motion.button
            ref={buttonRef}
            type="button"
            data-testid="assistant-fab"
            data-guide="assistente.fab"
            data-color={fabColor}
            aria-label={`Abrir o ${displayName}`}
            title={`${displayName} (Ctrl+Shift+A)`}
            aria-expanded={open}
            aria-haspopup="dialog"
            drag
            dragMomentum={false}
            dragElastic={0.12}
            dragConstraints={boundsRef}
            dragTransition={reduceMotion ? { bounceStiffness: 2000, bounceDamping: 100 } : { bounceStiffness: 380, bounceDamping: 32 }}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onDragEnd={onDragEnd}
            onKeyDown={onKeyDown}
            onClick={() => {
                if (dragged.current) {
                    dragged.current = false
                    return
                }
                setOpen((value) => !value)
            }}
            variants={reduceMotion ? undefined : FAB_VARIANTS}
            initial={reduceMotion ? undefined : "rest"}
            animate={reduceMotion ? undefined : "rest"}
            whileHover={reduceMotion ? undefined : "hover"}
            whileTap={reduceMotion ? undefined : "tap"}
            whileDrag={reduceMotion ? undefined : "drag"}
            // Posição salva em variáveis; o CSS nunca deixa o botão sob o notch ou a barra de gestos do app instalado (ZC-49).
            style={{ x, y, position: "fixed", "--fab-right": `${position.right}px`, "--fab-bottom": `${position.bottom}px`, touchAction: "none" } as MotionStyle}
            className={cn(
                FAB_SAFE_POSITION_CLASS,
                "z-sticky flex h-14 w-14 cursor-grab items-center justify-center rounded-full p-[2px] shadow-2xl outline-none active:cursor-grabbing",
                ASSISTANT_FAB_RING_CLASS[fabColor],
                "focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background",
            )}
        >
            {/* Halo e brilho: filhos `absolute` animados só por transform/opacity — não mudam o retângulo do botão
                (medido no `onDragEnd` para salvar a posição). Vem antes do conteúdo: o conteúdo pinta por cima. */}
            {!reduceMotion && !open && (
                <motion.span
                    data-testid="assistant-fab-halo"
                    aria-hidden
                    className="pointer-events-none absolute inset-0 rounded-full bg-primary"
                    initial={{ opacity: 0.35, scale: 1 }}
                    animate={{ opacity: [0.35, 0], scale: [1, 1.35] }}
                    transition={{ duration: 3.5, repeat: Infinity, ease: "easeOut" }}
                />
            )}
            {!reduceMotion && <motion.span aria-hidden variants={GLOW_VARIANTS} className="pointer-events-none absolute -inset-1 rounded-full bg-primary blur-md" />}
            <span data-testid="assistant-fab-disc" className={cn("relative flex h-full w-full items-center justify-center rounded-full ring-1 ring-inset", ASSISTANT_FAB_DISC_CLASS[fabColor])}>
                <motion.span
                    className="flex items-center justify-center"
                    animate={reduceMotion ? { rotate: 0 } : open ? { rotate: [0, -12, 10, 0] } : { rotate: [-6, 6, -6] }}
                    transition={reduceMotion ? { duration: 0 } : open ? { duration: 0.4 } : { duration: 6, repeat: Infinity, ease: "easeInOut" }}
                >
                    <AssistantMark />
                </motion.span>
            </span>
            {busy && (
                <span data-testid="assistant-fab-busy" className="absolute right-0.5 top-0.5 flex h-3 w-3">
                    {!reduceMotion && <motion.span className="absolute inset-0 rounded-full bg-amber-400" animate={{ opacity: [0.7, 0], scale: [1, 2.2] }} transition={{ duration: 1.4, repeat: Infinity }} />}
                    <span className="relative h-3 w-3 rounded-full bg-amber-400 ring-2 ring-background" />
                    <span className="sr-only">: respondendo</span>
                </span>
            )}
        </motion.button>
    )

    return (
        <>
            <div ref={boundsRef} aria-hidden className={cn("pointer-events-none fixed", FAB_SAFE_BOUNDS_CLASS)} />
            <AssistantSurface
                open={open}
                onOpenChange={setOpen}
                mobile={mobile}
                trigger={trigger}
                fabPosition={position}
                displayName={displayName}
                canConfigure={canConfigure}
                slug={slug}
                unavailableReason={available ? null : "Configure o provedor e o modelo do assistente para começar"}
            />
        </>
    )
}
