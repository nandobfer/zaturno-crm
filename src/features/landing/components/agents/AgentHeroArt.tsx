"use client"

import { motion } from "framer-motion"
import { ChartColumn, Check, Globe, MessageCircle, type LucideIcon } from "lucide-react"
import { AssistantMark } from "@/features/assistant/components/AssistantMark"
import type { LandingAgentId } from "../../agents"

const EMBLEMS: Record<Exclude<LandingAgentId, "assistente">, LucideIcon> = { atendente: MessageCircle, classificador: ChartColumn, garimpeiro: Globe }

/** Posições dos destaques flutuando ao redor do emblema (no máximo 5). */
const SPOTS = ["left-0 top-1/6", "right-0 top-1/4", "left-1/12 bottom-1/5", "right-1/12 bottom-1/6", "left-1/3 top-0"] as const

/**
 * Arte do início de uma página de agente (a partir de `lg`): o emblema do agente num anel com brilho e os destaques
 * flutuando. Decorativa (`aria-hidden`; os destaques já estão no texto). No Assistente, o emblema é a marca da
 * plataforma, nunca um robô genérico.
 */
export function AgentHeroArt({ agent, highlights }: { agent: LandingAgentId; highlights: string[] }) {
    const Icon = agent === "assistente" ? null : EMBLEMS[agent]
    return (
        <div aria-hidden className="pointer-events-none relative mx-auto aspect-square w-full select-none" data-testid="agent-hero-art">
            <motion.div
                className="absolute inset-1/6 rounded-circle border border-brand opacity-40"
                animate={{ rotate: 360 }}
                transition={{ duration: 40, ease: "linear", repeat: Infinity }}
                style={{ borderStyle: "dashed" }}
            />
            <div className="absolute inset-1/4 rounded-circle border border-default opacity-60" />
            <div
                className="absolute inset-1/3 flex items-center justify-center rounded-circle bg-surface-raised"
                style={{ boxShadow: "0 0 80px 10px color-mix(in oklab, var(--zaturno-destaque) 35%, transparent)" }}
            >
                {Icon ? <Icon className="size-1/2 text-icon-brand" strokeWidth={1.5} /> : <AssistantMark height={96} minHeight={64} />}
            </div>
            {highlights.slice(0, SPOTS.length).map((text, index) => (
                <motion.div
                    key={`${index}-${text}`}
                    className={`absolute ${SPOTS[index]} flex items-center gap-100 rounded-200 border border-default bg-surface-raised/80 px-150 py-100 text-body text-default shadow-overlay backdrop-blur-sm`}
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: [0, -8, 0] }}
                    transition={{ opacity: { duration: 0.4, delay: 0.3 + index * 0.15 }, y: { duration: 5 + index, repeat: Infinity, ease: "easeInOut", delay: index * 0.4 } }}
                >
                    <Check className="size-icon-sm shrink-0 text-icon-brand" />
                    {text}
                </motion.div>
            ))}
        </div>
    )
}
