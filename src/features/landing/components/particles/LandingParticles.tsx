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
 * Camada de partículas de um bloco da página de apresentação (ZC-9): decorativa, atrás do conteúdo e sem capturar o
 * ponteiro (o cursor é lido na janela). Monta o canvas uma vez, quando o bloco se aproxima da tela, e o tsParticles
 * pausa fora dela. Com `prefers-reduced-motion`, nenhum canvas.
 */
export function LandingParticles({ id, variant, className }: { id: string; variant: LandingParticlesVariant; className?: string }) {
    const ref = useRef<HTMLDivElement>(null)
    const reducedMotion = useReducedMotion() ?? false
    const near = useInView(ref, { once: true, margin: "200px" })
    const compact = useMediaQuery("(max-width: 767px)") === true

    return (
        <div ref={ref} aria-hidden className={cn("pointer-events-none absolute inset-0 overflow-hidden", className)} data-testid={`landing-particles-${variant}`}>
            {near && !reducedMotion && <LandingParticlesCanvas id={id} variant={variant} compact={compact} />}
        </div>
    )
}
