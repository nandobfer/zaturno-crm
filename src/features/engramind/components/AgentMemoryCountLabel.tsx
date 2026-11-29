"use client"

import { AnimatedNumber } from "@/components/motion/AnimatedNumber"

/** Contagem "N ativas" das memórias de um agente (universo e lista da ficha). */
export function AgentMemoryCountLabel({ count }: { count: number }) {
    return (
        <span className="text-caption text-subtle" data-testid="agent-memory-count">
            <AnimatedNumber value={count} /> {count === 1 ? "ativa" : "ativas"}
        </span>
    )
}
