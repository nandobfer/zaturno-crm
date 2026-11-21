import { cn } from "@/lib/utils"
import type { LandingContent } from "../schemas"
import type { LandingCtas } from "../utils/landing-cta"
import { LandingCtaButtons } from "./LandingCtaButtons"
import { LANDING_CONTAINER } from "./landing-layout"
import { Reveal } from "./Reveal"
import { LandingParticles } from "./particles/LandingParticles"

const GLOW = "radial-gradient(70% 90% at 50% 0%, color-mix(in oklab, var(--zaturno-destaque) 18%, transparent) 0%, transparent 70%)"

/** Convite final: faixa destacada com a rede de partículas do início (linhas que se ligam ao cursor, ZC-13). */
export function LandingFinalCta({ ctas, content }: { ctas: LandingCtas; content: LandingContent["convite"] }) {
    return (
        <section aria-labelledby="landing-cta-titulo" className="py-800 lg:py-1000">
            <div className={LANDING_CONTAINER}>
                <Reveal className="relative overflow-hidden rounded-400 border border-brand bg-surface-raised px-300 py-800 lg:px-400 lg:py-1000">
                    <div aria-hidden className="pointer-events-none absolute inset-0" style={{ backgroundImage: GLOW }} />
                    <LandingParticles id="landing-cta-particles" variant="constellation" />
                    <div className={cn("relative mx-auto flex max-w-2xl flex-col items-center gap-300 text-center")}>
                        <h2 id="landing-cta-titulo" className="text-heading-xxlarge text-balance text-default sm:text-4xl">
                            {content.titulo}
                        </h2>
                        <p className="text-body-large text-pretty text-subtle">{content.texto}</p>
                        <LandingCtaButtons ctas={ctas} className="justify-center" />
                    </div>
                </Reveal>
            </div>
        </section>
    )
}
