"use client"

import { motion } from "framer-motion"
import { Check } from "lucide-react"
import { useMediaQuery } from "@/hooks/useMediaQuery"
import { cn } from "@/lib/utils"
import { LANDING_HERO } from "../content"
import type { LandingCtas } from "../utils/landing-cta"
import { LandingCtaButtons } from "./LandingCtaButtons"
import { LandingHeroArt } from "./LandingHeroArt"
import { LANDING_CONTAINER } from "./landing-layout"
import { LandingParticles } from "./particles/LandingParticles"

/** A arte só aparece a partir de `lg`; abaixo disso nem monta (o globo e os cartões animados não rodam no celular). */
export const LANDING_HERO_ART_MEDIA_QUERY = "(min-width: 1024px)"

const enter = (delay: number) => ({ initial: { opacity: 0, y: 18 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.5, delay, ease: [0.22, 1, 0.36, 1] as const } })

/** Início: benefício em destaque, botões da sessão e a arte da entrada, sobre a constelação de partículas. */
export function LandingHero({ ctas }: { ctas: LandingCtas }) {
    // Com movimento reduzido, o `MotionConfig` do layout raiz deixa só o esmaecer (mesmo HTML no servidor e no cliente).
    const motionOf = enter
    // `null` no servidor e na hidratação: a arte entra só no cliente, quando a largura é conhecida.
    const wide = useMediaQuery(LANDING_HERO_ART_MEDIA_QUERY) === true
    return (
        <section aria-labelledby="landing-hero-titulo" className="relative flex min-h-svh items-center overflow-hidden pb-800 pt-1000">
            <LandingParticles id="landing-hero-particles" variant="constellation" />
            <div className={cn(LANDING_CONTAINER, "relative grid items-center gap-600 lg:grid-cols-2")}>
                <div className="flex flex-col gap-400">
                    <motion.p {...motionOf(0)} className="eyebrow text-brand">
                        {LANDING_HERO.eyebrow}
                    </motion.p>
                    <motion.h1 {...motionOf(0.05)} id="landing-hero-titulo" className="text-4xl font-bold tracking-tight text-balance text-default sm:text-5xl lg:text-6xl">
                        {LANDING_HERO.title} <span className="text-brand">{LANDING_HERO.highlight}</span>
                    </motion.h1>
                    <motion.p {...motionOf(0.1)} className="max-w-xl text-body-large text-pretty text-subtle sm:text-xl">
                        {LANDING_HERO.subtitle}
                    </motion.p>
                    <motion.div {...motionOf(0.15)}>
                        <LandingCtaButtons ctas={ctas} />
                    </motion.div>
                    <motion.ul {...motionOf(0.2)} className="flex flex-col gap-100 sm:flex-row sm:flex-wrap sm:gap-300" aria-label="Destaques">
                        {LANDING_HERO.highlights.map((text) => (
                            <li key={text} className="flex items-center gap-100 text-body text-subtle">
                                <Check aria-hidden className="size-icon-sm shrink-0 text-icon-brand" />
                                {text}
                            </li>
                        ))}
                    </motion.ul>
                </div>
                {wide && (
                    <motion.div {...motionOf(0.2)} className="hidden lg:block">
                        <LandingHeroArt />
                    </motion.div>
                )}
            </div>
        </section>
    )
}
