"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { motion } from "framer-motion"
import type { Container } from "@tsparticles/engine"
import Particles, { ParticlesProvider } from "@tsparticles/react"
import { registerParticlesPlugins } from "@/components/particles/register-particles"
import { buildLandingParticlesOptions, LANDING_PARTICLES_COLOR_TOKEN, type LandingParticlesVariant } from "./landing-particles-options"

/**
 * Canvas de um clima (carregado sob demanda por `LandingParticles`). Sem o token de cor, não desenha. `active` falso
 * pausa a animação (a camada saiu da tela) e verdadeiro a retoma.
 */
export function LandingParticlesCanvas({ id, variant, compact, active }: { id: string; variant: LandingParticlesVariant; compact: boolean; active: boolean }) {
    const [color, setColor] = useState<string | null>(null)
    const container = useRef<Container | undefined>(undefined)
    const activeRef = useRef(active)
    const readColor = useCallback((element: HTMLDivElement | null) => {
        if (!element) return
        setColor(getComputedStyle(element).getPropertyValue(LANDING_PARTICLES_COLOR_TOKEN).trim() || null)
    }, [])
    const options = useMemo(() => (color ? buildLandingParticlesOptions({ variant, color, compact }) : null), [variant, color, compact])
    // Estável: o `Particles` recarrega o canvas quando esta função muda.
    const loaded = useCallback((loadedContainer?: Container) => {
        container.current = loadedContainer
        if (!activeRef.current) loadedContainer?.pause()
    }, [])

    useEffect(() => {
        if (activeRef.current === active) return
        activeRef.current = active
        const current = container.current
        if (!current || current.destroyed) return
        if (active) current.play()
        else current.pause()
    }, [active])

    return (
        <motion.div ref={readColor} className="absolute inset-0" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.3, ease: "easeOut" }}>
            {options && (
                <ParticlesProvider init={registerParticlesPlugins}>
                    <Particles id={id} options={options} particlesLoaded={loaded} className="h-full w-full" />
                </ParticlesProvider>
            )}
        </motion.div>
    )
}
