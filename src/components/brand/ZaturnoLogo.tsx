import Image from "next/image"
import { cn } from "@/lib/utils"

/**
 * Marca da plataforma (manual Zaturno v0.1). As cores do logo nunca mudam com o tema nem com a empresa:
 * sobre fundo escuro, use a versão negativa. O símbolo não aparece com menos de 32px (abaixo disso, só o
 * favicon, `src/app/icon.svg`).
 */

const MIN_SYMBOL_HEIGHT = 32

const LOGOS = {
    symbol: { positive: "/brand/zaturno-simbolo.svg", negative: "/brand/zaturno-simbolo-negativa.svg", ratio: 1, alt: "Zaturno" },
    horizontal: { positive: "/brand/zaturno-horizontal.svg", negative: "/brand/zaturno-horizontal-negativa.svg", ratio: 456 / 103, alt: "Zaturno" },
    crm: { positive: "/brand/zaturno-crm.svg", negative: "/brand/zaturno-crm-negativa.svg", ratio: 456 / 103, alt: "Zaturno CRM" },
} as const

interface ZaturnoLogoProps {
    /**
     * `symbol`: só o símbolo; `horizontal`: principal sem descritor (manual: dentro do sistema); `crm`: com o
     * descritor "CRM embaixo" (manual: só na tela de entrada).
     */
    variant?: keyof typeof LOGOS
    /** `negative` sobre fundo escuro (azul institucional ou foto com véu); `auto` segue o tema (barra neutra). */
    tone?: "positive" | "negative" | "auto"
    /** Altura em px. */
    height?: number
    className?: string
    priority?: boolean
}

export function ZaturnoLogo({ variant = "crm", tone = "positive", height = 40, className, priority }: ZaturnoLogoProps) {
    const logo = LOGOS[variant]
    const h = variant === "symbol" ? Math.max(height, MIN_SYMBOL_HEIGHT) : height
    const width = Math.round(h * logo.ratio)
    if (tone === "auto") {
        return (
            <>
                <Image src={logo.positive} alt={logo.alt} height={h} width={width} className={cn("dark:hidden", className)} priority={priority} unoptimized />
                <Image src={logo.negative} alt={logo.alt} height={h} width={width} className={cn("hidden dark:block", className)} priority={priority} unoptimized />
            </>
        )
    }
    return <Image src={logo[tone]} alt={logo.alt} height={h} width={width} className={className} priority={priority} unoptimized />
}
