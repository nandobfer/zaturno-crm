"use client"

import { motion } from "framer-motion"
import { fadeUp } from "@/components/motion/presets"
import { cn } from "@/lib/utils"
import { PURCHASE_TAG_LABELS, type PurchaseTag } from "../constants"

const TONE: Record<PurchaseTag, string> = {
    compra_frequente: "border-transparent bg-accent-blue-subtler text-accent-blue",
    esfriando: "border-transparent bg-accent-orange-subtler text-accent-orange",
    novo_cliente: "border-transparent bg-accent-purple-subtler text-accent-purple",
}

export const PURCHASE_TAG_HINTS: Record<PurchaseTag, string> = {
    compra_frequente: "Compra com frequência (frequência de 12 meses dentro do limite da empresa) e está no ritmo.",
    esfriando: "Ainda ativo, mas já passou do próprio ritmo de compra sem comprar.",
    novo_cliente: "Primeira compra recente, dentro do prazo de cliente novo da empresa.",
}

/** Tags de perfil de compra (selos); com `max`, mostra as primeiras e "+N" com as demais na dica. */
export function PurchaseTags({ tags, max, className }: { tags: readonly PurchaseTag[]; max?: number; className?: string }) {
    if (tags.length === 0) return null
    const shown = max ? tags.slice(0, max) : tags
    const rest = tags.slice(shown.length)
    return (
        <span className={cn("inline-flex flex-wrap items-center gap-1", className)}>
            {shown.map((tag) => (
                <motion.span key={tag} variants={fadeUp} initial="hidden" animate="visible" title={PURCHASE_TAG_HINTS[tag]} className={cn("inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium", TONE[tag])}>
                    {PURCHASE_TAG_LABELS[tag]}
                </motion.span>
            ))}
            {rest.length > 0 && (
                <span title={rest.map((tag) => PURCHASE_TAG_LABELS[tag]).join(", ")} className="text-[11px] font-medium text-muted-foreground">
                    +{rest.length}
                </span>
            )}
        </span>
    )
}
