"use client"

import { motion } from "framer-motion"
import { Check } from "lucide-react"
import { useMediaQuery } from "@/hooks/useMediaQuery"
import { cn } from "@/lib/utils"
import type { LandingAgentId } from "../../agents"
import type { AgentPageContent } from "../../agent-schemas"
import type { LandingCtas } from "../../utils/landing-cta"
import { LandingCtaButtons } from "../LandingCtaButtons"
import { LANDING_CONTAINER, LANDING_HERO_ART_MEDIA_QUERY } from "../landing-layout"
import { AgentHeroArt } from "./AgentHeroArt"

const enter = (delay: number) => ({ initial: { opacity: 0, y: 18 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.5, delay, ease: [0.22, 1, 0.36, 1] as const } })

/**
 * Início de uma página de agente (ZC-58): o mesmo desenho do início da landing (sobretítulo, título com destaque no
 * neon, subtítulo, botões e destaques), sem rede de partículas própria (só o fundo da página) e com a arte do agente a
 * partir de `lg` (abaixo disso ela nem monta).
 */
export function AgentHero({ agent, ctas, content }: { agent: LandingAgentId; ctas: LandingCtas; content: AgentPageContent["inicio"] }) {
    const wide = useMediaQuery(LANDING_HERO_ART_MEDIA_QUERY) === true
    return (
        <section aria-labelledby="agent-hero-titulo" className="relative flex min-h-svh items-center overflow-hidden pb-800 pt-1000">
            <div className={cn(LANDING_CONTAINER, "relative grid items-center gap-600 lg:grid-cols-2")}>
                <div className="flex flex-col gap-400">
                    <motion.p {...enter(0)} className="eyebrow text-brand">
                        {content.chamada}
                    </motion.p>
                    <motion.h1 {...enter(0.05)} id="agent-hero-titulo" className="text-4xl font-bold tracking-tight text-balance text-default sm:text-5xl lg:text-6xl">
                        {content.titulo} <span className="text-brand">{content.destaque}</span>
                    </motion.h1>
                    <motion.p {...enter(0.1)} className="max-w-xl text-body-large text-pretty text-subtle sm:text-xl">
                        {content.subtitulo}
                    </motion.p>
                    <motion.div {...enter(0.15)}>
                        <LandingCtaButtons ctas={ctas} />
                    </motion.div>
                    {content.destaques.length > 0 && (
                        <motion.ul {...enter(0.2)} className="flex flex-col gap-100 sm:flex-row sm:flex-wrap sm:gap-300" aria-label="Destaques">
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
                    <motion.div {...enter(0.2)} className="hidden lg:block">
                        <AgentHeroArt agent={agent} highlights={content.destaques.map((item) => item.texto)} />
                    </motion.div>
                )}
            </div>
        </section>
    )
}
