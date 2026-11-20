"use client"

import { AnimatedNumber } from "@/components/motion/AnimatedNumber"

/** Valor animado; métrica não informada aparece como tal (nunca vira zero). */
export function UsageValue({ value, format, missing = "Não informado" }: { value: number | null; format: (value: number) => string; missing?: string }) {
    if (value === null) return <span className="text-muted-foreground" title="Métrica não informada">{missing}</span>
    return <AnimatedNumber value={value} formatter={format} duration={0.3} />
}
