"use client"

import Image from "next/image"
import { motion, useReducedMotion } from "framer-motion"
import { AUTH_SLIDE_INTERVAL_MS, AUTH_SLIDES } from "../constants"
import { useLoginCarousel } from "../hooks/useLoginCarousel"

const FADE_S = 1.6

/**
 * Fotos dos segmentos em tela cheia, sem controles. Todas ficam montadas (a próxima já está carregada, sem
 * piscar); a troca é por opacidade, com uma aproximação quase imperceptível na foto da vez. Decorativo.
 * Só a primeira tem prioridade; as outras usam o carregamento preguiçoso padrão, que no computador baixa
 * logo (estão na tela, só transparentes) e no celular não baixa (carrossel oculto).
 * Exceção de duração à regra de 150–300 ms: troca de fundo da tela de abertura, que não bloqueia interação.
 */
export function LoginCarousel() {
    const reduce = useReducedMotion()
    const active = useLoginCarousel(AUTH_SLIDES.length, AUTH_SLIDE_INTERVAL_MS)
    return (
        <div aria-hidden data-testid="login-carousel" className="absolute inset-0 overflow-hidden">
            {AUTH_SLIDES.map((slide, index) => (
                <motion.div
                    key={slide.src}
                    data-active={index === active}
                    className="absolute inset-0"
                    initial={false}
                    animate={{ opacity: index === active ? 1 : 0, scale: index === active && !reduce ? 1.03 : 1 }}
                    transition={{
                        opacity: { duration: FADE_S, ease: "easeInOut" },
                        scale: { duration: index === active ? AUTH_SLIDE_INTERVAL_MS / 1000 + FADE_S : 0, ease: "linear" },
                    }}
                >
                    <Image src={slide.src} alt="" fill sizes="100vw" priority={index === 0} className="object-cover object-[60%_center]" />
                </motion.div>
            ))}
        </div>
    )
}
