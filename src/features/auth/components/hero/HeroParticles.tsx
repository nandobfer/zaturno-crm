"use client"

import { useCallback, useMemo, useState } from "react"
import { motion, useReducedMotion } from "framer-motion"
import Particles, { ParticlesProvider, type ParticlesPluginRegistrar } from "@tsparticles/react"
import { loadSlim } from "@tsparticles/slim"
import { loadManualParticlesPlugin } from "@tsparticles/plugin-manual-particles"
import { buildHeroParticlesOptions, HERO_PARTICLES_COLOR_TOKEN } from "./hero-particles-options"

const registerPlugins: ParticlesPluginRegistrar = async (engine) => {
    await loadSlim(engine)
    await loadManualParticlesPlugin(engine)
}

/**
 * Rede de partículas da arte da entrada (tsParticles): nós e linhas tênues que derivam devagar e se ligam ao cursor.
 * A cor vem do token do tema da plataforma, lido do próprio elemento (dentro da moldura `data-brand="zaturno"`).
 * É a única camada da arte que recebe o ponteiro; as camadas por cima são `pointer-events-none`.
 */
export function HeroParticles() {
    const reducedMotion = useReducedMotion() ?? false
    const [color, setColor] = useState<string | null>(null)

    const readColor = useCallback((element: HTMLDivElement | null) => {
        if (!element) return
        const value = getComputedStyle(element).getPropertyValue(HERO_PARTICLES_COLOR_TOKEN).trim()
        setColor(value || null)
    }, [])

    const options = useMemo(() => (color ? buildHeroParticlesOptions({ color, reducedMotion }) : null), [color, reducedMotion])

    return (
        <motion.div
            ref={readColor}
            aria-hidden
            className="pointer-events-auto absolute inset-0"
            initial={reducedMotion ? false : { opacity: 0 }}
            animate={reducedMotion ? undefined : { opacity: 1 }}
            transition={{ duration: 0.25, ease: "easeOut" }}
            data-testid="auth-hero-particles"
        >
            {options && (
                <ParticlesProvider init={registerPlugins}>
                    <Particles id="auth-hero-particles-canvas" options={options} className="h-full w-full" />
                </ParticlesProvider>
            )}
        </motion.div>
    )
}
