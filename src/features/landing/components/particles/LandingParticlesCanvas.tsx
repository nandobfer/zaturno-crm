"use client"

import { useCallback, useMemo, useState } from "react"
import { motion } from "framer-motion"
import Particles, { ParticlesProvider } from "@tsparticles/react"
import { registerParticlesPlugins } from "@/components/particles/register-particles"
import { buildLandingParticlesOptions, LANDING_PARTICLES_COLOR_TOKEN, type LandingParticlesVariant } from "./landing-particles-options"

/** Canvas de um clima (carregado sob demanda por `LandingParticles`). Sem o token de cor, não desenha. */
export function LandingParticlesCanvas({ id, variant, compact }: { id: string; variant: LandingParticlesVariant; compact: boolean }) {
    const [color, setColor] = useState<string | null>(null)
    const readColor = useCallback((element: HTMLDivElement | null) => {
        if (!element) return
        setColor(getComputedStyle(element).getPropertyValue(LANDING_PARTICLES_COLOR_TOKEN).trim() || null)
    }, [])
    const options = useMemo(() => (color ? buildLandingParticlesOptions({ variant, color, compact }) : null), [variant, color, compact])

    return (
        <motion.div ref={readColor} className="absolute inset-0" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.3, ease: "easeOut" }}>
            {options && (
                <ParticlesProvider init={registerParticlesPlugins}>
                    <Particles id={id} options={options} className="h-full w-full" />
                </ParticlesProvider>
            )}
        </motion.div>
    )
}
