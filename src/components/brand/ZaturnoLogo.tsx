"use client"

import Image from "next/image"
import { cn } from "@/lib/utils"
import { usePlatformBrand } from "@/features/platform-theme/components/PlatformBrandProvider"

/**
 * Marca da plataforma: os arquivos da integração Tema (ou os de fábrica, `public/brand/`). O logo com nome e o
 * ícone transparente são claros (brancos): sobre fundo claro, vale a versão para fundo claro enviada; sem ela,
 * a versão clara escurecida por filtro. O símbolo não aparece com menos de 32px (abaixo disso, só o favicon).
 */

const MIN_SYMBOL_HEIGHT = 32

/** Proporção dos arquivos de fábrica (largura ÷ altura); arquivos enviados usam a própria (largura automática). */
const VARIANTS = {
    symbol: { onDark: "iconeTransparente", onLight: "iconeTransparenteClaro", ratio: 882 / 555, alt: "Zaturno" },
    horizontal: { onDark: "logoNome", onLight: "logoNomeClaro", ratio: 959 / 96, alt: "Zaturno" },
    crm: { onDark: "logoNome", onLight: "logoNomeClaro", ratio: 959 / 96, alt: "Zaturno CRM" },
} as const

interface ZaturnoLogoProps {
    /** `symbol`: só o ícone; `horizontal`: logo com nome; `crm`: logo com nome (nome acessível "Zaturno CRM"). */
    variant?: keyof typeof VARIANTS
    /** `negative` sobre fundo escuro; `positive` sobre fundo claro; `auto` segue o fundo (tema e barra). */
    tone?: "positive" | "negative" | "auto"
    /** Altura em px. */
    height?: number
    /**
     * Piso de altura do símbolo (padrão 32 px, o mínimo legível). Superfícies decorativas pequenas — como o
     * avatar das respostas do assistente — podem passar o próprio piso (0 = sem piso).
     */
    minHeight?: number
    className?: string
    priority?: boolean
}

export function ZaturnoLogo({ variant = "crm", tone = "positive", height = 40, minHeight = MIN_SYMBOL_HEIGHT, className, priority }: ZaturnoLogoProps) {
    const urls = usePlatformBrand()
    const logo = VARIANTS[variant]
    const h = variant === "symbol" ? Math.max(height, minHeight) : height
    const width = Math.round(h * logo.ratio)
    const onDark = urls[logo.onDark]
    const onLight = urls[logo.onLight]

    const image = (src: string, extra?: string, testId?: string) => (
        <Image
            src={src}
            alt={logo.alt}
            height={h}
            width={width}
            style={{ height: h, width: "auto" }}
            className={cn(extra, className)}
            data-testid={testId}
            priority={priority}
            unoptimized
        />
    )
    // Sem versão para fundo claro: a clara escurecida (silhueta).
    const light = (extra?: string) => (onLight ? image(onLight, extra, "zaturno-logo-light") : image(onDark, cn("brightness-0", extra), "zaturno-logo-light"))

    if (tone === "negative") return image(onDark, undefined, "zaturno-logo-dark")
    if (tone === "positive") return light()
    // `auto`: as duas montadas; crm.css mostra uma conforme o fundo (tema Escuro, barra no painel verde).
    return (
        <>
            {light("zt-logo-light")}
            {image(onDark, "zt-logo-dark", "zaturno-logo-dark")}
        </>
    )
}
