"use client"

import { ZaturnoLogo } from "@/components/brand/ZaturnoLogo"
import { cn } from "@/lib/utils"

/**
 * Marca do assistente: o **Ícone transparente** da integração Tema (`iconeTransparente`, o claro, para fundo escuro;
 * sem envio, o de fábrica), pelo `ZaturnoLogo` — nunca um ícone genérico nem o favicon (que tem fundo quadrado).
 * Decorativa: o nome acessível é de quem a envolve (o `alt` do logo fica fora da árvore de acessibilidade).
 * `tone`: `negative` (versão clara) sobre o disco do FAB; `auto` sobre a superfície do chat, que segue o tema.
 */
export function AssistantMark({ height = 32, tone = "negative", className }: { height?: number; tone?: "negative" | "positive" | "auto"; className?: string }) {
    return (
        <span aria-hidden data-testid="assistant-mark" className={cn("pointer-events-none flex select-none items-center justify-center", className)}>
            <ZaturnoLogo variant="symbol" tone={tone} height={height} className="drop-shadow-sm" />
        </span>
    )
}
