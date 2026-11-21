"use client"

import { motion } from "framer-motion"
import { Check } from "lucide-react"
import { useMediaQuery } from "@/hooks/useMediaQuery"
import { cn } from "@/lib/utils"
import type { LandingContent } from "../schemas"
import type { LandingCtas } from "../utils/landing-cta"
import { LandingCtaButtons } from "./LandingCtaButtons"
import { LandingHeroArt } from "./LandingHeroArt"
import { LANDING_CONTAINER } from "./landing-layout"
import { LandingParticles } from "./particles/LandingParticles"

/** A arte só aparece a partir de `lg`; abaixo disso nem monta (o globo e os cartões animados não rodam no celular). */
export const LANDING_HERO_ART_MEDIA_QUERY = "(min-width: 1024px)"

const enter = (delay: number) => ({ initial: { opacity: 0, y: 18 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.5, delay, ease: [0.22, 1, 0.36, 1] as const } })

/**
 * Início: benefício em destaque, botões da sessão e a arte da entrada, sobre a rede de partículas (quando ligada na
 * integração "Landing Page", ZC-14; desligada, fica só o fundo de partículas da página).
 */
export function LandingHero({ ctas, content, network }: { ctas: LandingCtas; content: LandingContent["inicio"]; network: boolean }) {
    // Com movimento reduzido, o `MotionConfig` do layout raiz deixa só o esmaecer (mesmo HTML no servidor e no cliente).
    const motionOf = enter
    // `null` no servidor e na hidratação: a arte entra só no cliente, quando a largura é conhecida.
    const wide = useMediaQuery(LANDING_HERO_ART_MEDIA_QUERY) === true
    return (
        <section aria-labelledby="landing-hero-titulo" className="relative flex min-h-svh items-center overflow-hidden pb-800 pt-1000">
            {network && <LandingParticles id="landing-hero-particles" variant="constellation" />}
            <div className={cn(LANDING_CONTAINER, "relative grid items-center gap-600 lg:grid-cols-2")}>
                <div className="flex flex-col gap-400">
                    <motion.p {...motionOf(0)} className="eyebrow text-brand">
                        {content.chamada}
                    </motion.p>
                    <motion.h1 {...motionOf(0.05)} id="landing-hero-titulo" className="text-4xl font-bold tracking-tight text-balance text-default sm:text-5xl lg:text-6xl">
                        {content.titulo} <span className="text-brand">{content.destaque}</span>
                    </motion.h1>
                    <motion.p {...motionOf(0.1)} className="max-w-xl text-body-large text-pretty text-subtle sm:text-xl">
                        {content.subtitulo}
                    </motion.p>
                    <motion.div {...motionOf(0.15)}>
                        <LandingCtaButtons ctas={ctas} />
                    </motion.div>
                    {content.destaques.length > 0 && (
                        <motion.ul {...motionOf(0.2)} className="flex flex-col gap-100 sm:flex-row sm:flex-wrap sm:gap-300" aria-label="Destaques">
                            {content.destaques.map((item) => (
                                <li key={item.id} className="flex items-center gap-100 text-body text-subtle">
                                    <Check aria-hidden className="size-icon-sm shrink-0 text-icon-brand" />
                                    {item.texto}
                                </li>
                            ))}
                        </motion.ul>
                    )}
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
