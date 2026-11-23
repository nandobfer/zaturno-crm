"use client"

import { ZaturnoLogo } from "@/components/brand/ZaturnoLogo"
import { cn } from "@/lib/utils"

/**
 * Marca do assistente: o **Ícone transparente** da integração Tema (`iconeTransparente`, o claro, para fundo escuro;
 * sem envio, o de fábrica), pelo `ZaturnoLogo` — nunca um ícone genérico nem o favicon (que tem fundo quadrado).
 * Decorativa: o nome acessível é de quem a envolve (o `alt` do logo fica fora da árvore de acessibilidade).
 * `tone`: `negative` (versão clara) sobre o disco do FAB; `auto` sobre a superfície do chat, que segue o tema.
 * `minHeight`: piso do símbolo (padrão 32 px); o avatar das respostas passa 0 para caber no círculo pequeno.
 */
export function AssistantMark({
    height = 32,
    minHeight = 32,
    tone = "negative",
    className,
    logoClassName,
}: {
    height?: number
    minHeight?: number
    tone?: "negative" | "positive" | "auto"
    className?: string
    /** Classes da imagem (ex.: `max-w-full object-contain` quando o avatar limita a largura). */
    logoClassName?: string
}) {
    return (
        <span aria-hidden data-testid="assistant-mark" className={cn("pointer-events-none flex select-none items-center justify-center", className)}>
            <ZaturnoLogo variant="symbol" tone={tone} height={height} minHeight={minHeight} className={cn("drop-shadow-sm", logoClassName)} />
        </span>
    )
}
