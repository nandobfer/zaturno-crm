"use client"

import { useRef } from "react"
import dynamic from "next/dynamic"
import { useInView, useReducedMotion } from "framer-motion"
import { useMediaQuery } from "@/hooks/useMediaQuery"
import { cn } from "@/lib/utils"
import type { LandingParticlesVariant } from "./landing-particles-options"

// Só no cliente e só quando o bloco chega perto da tela: o pacote do tsParticles nem é baixado antes disso.
const LandingParticlesCanvas = dynamic(() => import("./LandingParticlesCanvas").then((mod) => mod.LandingParticlesCanvas), { ssr: false })

/**
 * Onde a camada fica:
 * - `block`: atrás de um bloco (`absolute inset-0`), como a rede do início e a do convite final;
 * - `page`: fundo da página inteira, fixo na janela (`fixed inset-0`), enquanto o conteúdo rola por cima.
 */
export type LandingParticlesLayer = "block" | "page"

/**
 * Camada de partículas da página de apresentação (ZC-9, ZC-13): decorativa, atrás do conteúdo e sem capturar o
 * ponteiro (o cursor é lido na janela). Monta o canvas uma vez, quando a camada se aproxima da tela, e o pausa
 * enquanto ela está fora (o `pauseOnOutsideViewport` do tsParticles não age quando o cursor é lido na janela). Com
 * `prefers-reduced-motion`, nenhum canvas.
 */
export function LandingParticles({ id, variant, layer = "block", className }: { id: string; variant: LandingParticlesVariant; layer?: LandingParticlesLayer; className?: string }) {
    const ref = useRef<HTMLDivElement>(null)
    const reducedMotion = useReducedMotion() ?? false
    const near = useInView(ref, { once: true, margin: "200px" })
    const visible = useInView(ref)
    const compact = useMediaQuery("(max-width: 767px)") === true

    return (
        <div
            ref={ref}
            aria-hidden
            className={cn("pointer-events-none inset-0 overflow-hidden", layer === "page" ? "fixed" : "absolute", className)}
            data-testid={`landing-particles-${variant}`}
            data-layer={layer}
        >
            {near && !reducedMotion && <LandingParticlesCanvas id={id} variant={variant} compact={compact} active={visible} />}
        </div>
    )
}
