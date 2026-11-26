import type { ReactNode, Ref } from "react"
import { cn } from "@/lib/utils"

/**
 * Moldura das demonstrações (ZC-58): `figure` com a descrição publicada como legenda. Os textos da demo ficam no HTML
 * desde o servidor (só a opacidade anima), sem região viva: o loop não é anunciado por leitores de tela.
 */
export function DemoFrame({ caption, children, className, ref, testId }: { caption: string; children: ReactNode; className?: string; ref?: Ref<HTMLElement>; testId?: string }) {
    return (
        <figure ref={ref} className="flex flex-col items-center gap-300" data-testid={testId}>
            <div
                className={cn("w-full max-w-2xl overflow-hidden rounded-400 border border-default bg-surface-raised/80 p-200 shadow-overlay backdrop-blur-sm sm:p-300", className)}
                style={{ boxShadow: "0 0 60px -10px color-mix(in oklab, var(--zaturno-destaque) 30%, transparent)" }}
            >
                {children}
            </div>
            <figcaption className="max-w-xl text-center text-body text-subtle">{caption}</figcaption>
        </figure>
    )
}

/** Visível no passo atual? Estado de opacidade/deslocamento comum às demos. */
export const shown = (visible: boolean) => ({ opacity: visible ? 1 : 0, y: visible ? 0 : 10 })
export const demoTransition = { duration: 0.3, ease: "easeOut" } as const
