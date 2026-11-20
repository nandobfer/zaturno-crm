"use client"

import { motion, type Variants } from "framer-motion"
import { ZaturnoLogo } from "@/components/brand/ZaturnoLogo"
import { AUTH_COPY } from "../constants"

const stagger: Variants = { hidden: {}, show: { transition: { staggerChildren: 0.12, delayChildren: 0.2 } } }
const fadeUp: Variants = {
    hidden: { opacity: 0, y: 16 },
    show: { opacity: 1, y: 0, transition: { duration: 0.6, ease: "easeOut" } },
}

/** Leve escurecida à direita: o cartão de login lê bem sobre qualquer foto. */
const SHADE = "linear-gradient(to left, rgb(0 0 0 / 0.28), transparent 45%)"
/** Véu azul: cobre o lado do texto e se dissolve na diagonal. */
const VEIL =
    "linear-gradient(112deg, var(--zaturno-azul) 0%, var(--zaturno-azul) 28%, color-mix(in oklab, var(--zaturno-azul) 82%, transparent) 37%, color-mix(in oklab, var(--zaturno-azul) 35%, transparent) 46%, transparent 56%)"
/** Feixe ciano translúcido ao longo da diagonal, mais forte em cima (máscara). */
const BEAM =
    "linear-gradient(112deg, transparent 33%, color-mix(in oklab, var(--zaturno-ciano) 55%, transparent) 40%, color-mix(in oklab, var(--zaturno-ciano) 22%, transparent) 48%, transparent 58%)"
const BEAM_FADE = "linear-gradient(to bottom, black 0%, transparent 85%)"

/**
 * Marca do login sobre as fotos (computador), no modelo da capa do manual: leve escurecida à direita, véu azul
 * Zaturno que se dissolve na diagonal, feixe ciano e, à esquerda, logo, frase, traço ciano e assinatura.
 * Cores só pelos tokens da plataforma (`--zaturno-*`); o logo usa a versão negativa.
 */
export function AuthBrandPanel() {
    return (
        <div data-testid="auth-brand-panel" className="pointer-events-none absolute inset-0 hidden lg:block">
            <div aria-hidden className="absolute inset-0" style={{ background: SHADE }} />
            <div aria-hidden className="absolute inset-0" style={{ background: VEIL }} />
            <div
                aria-hidden
                data-testid="auth-beam"
                className="absolute inset-0 mix-blend-screen"
                style={{ background: BEAM, maskImage: BEAM_FADE, WebkitMaskImage: BEAM_FADE }}
            />
            <motion.div className="relative flex h-full w-[58%] max-w-[40rem] flex-col justify-center gap-600 px-800" variants={stagger} initial="hidden" animate="show">
                <motion.div variants={fadeUp}>
                    <ZaturnoLogo variant="crm" tone="negative" height={64} priority />
                </motion.div>
                <div className="flex flex-col gap-400">
                    <motion.p variants={fadeUp} className="text-[3.25rem] font-medium leading-[1.08] tracking-[-0.015em] text-white">
                        <span className="block">{AUTH_COPY.frase[0]}</span>
                        <span className="block">{AUTH_COPY.frase[1]}</span>
                    </motion.p>
                    <motion.span variants={fadeUp} aria-hidden className="h-[3px] w-16 rounded-full bg-[var(--zaturno-ciano)]" />
                    <motion.p variants={fadeUp} className="flex flex-col gap-100 text-[0.9375rem] font-medium uppercase tracking-[0.2em]">
                        <span className="text-[var(--sp-brand-bold-pressed-dark)]">{AUTH_COPY.assinatura[0]}</span>
                        <span className="text-[color-mix(in_oklab,white_80%,transparent)]">{AUTH_COPY.assinatura[1]}</span>
                    </motion.p>
                </div>
            </motion.div>
        </div>
    )
}
