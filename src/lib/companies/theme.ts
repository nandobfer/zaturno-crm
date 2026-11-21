/**
 * Tema da empresa a partir das cores do cadastro, pelo whitelabel do Design System Zaturno: a cor
 * cadastrada vira os 5 valores de marca (claro e escuro), mantendo o tom e ajustando só a luminosidade para o
 * contraste AA. Cor inválida → paleta da plataforma (Zaturno), que já vale no <html>.
 */

import type { CSSProperties } from "react"
import { brandCss, brandFromColor, brandStyle } from "@/lib/zaturno/whitelabel"

/**
 * Destaque da paleta de fábrica da plataforma (Zaturno, tema claro: o neon escurecido para o contraste): o que
 * vale com cor inválida. Um teste confere que é o mesmo de `derivePlatformTheme` com a cor de fábrica. É só o valor de
 * referência: a interface de uma empresa sem cor não aplica marca nem `--chart-*` próprios e herda do `<html>` o
 * tema salvo na integração Tema (`companyThemeStyle` e `companyChartStyle` devolvem vazio).
 */
export const PLATFORM_PRIMARY = "#00844A"

/** Valor de `data-brand` do contêiner com a marca da empresa (não é uma paleta do DS: os valores vêm do style). */
export const COMPANY_BRAND_ATTRIBUTE = "empresa"

export interface CompanyColors {
    primaria: string
    secundaria?: string | null
}

export interface ResolvedTheme {
    /** Destaque no tema claro (botões, links, item ativo). */
    primary: string
    /** A cor cadastrada precisou mudar de luminosidade para ficar legível. */
    adjusted: boolean
    /** Cor inválida ou ausente: vale a paleta da plataforma. */
    platform: boolean
}

export function resolveTheme(colors: CompanyColors | null | undefined): ResolvedTheme {
    const brand = brandFromColor(colors?.primaria ?? "")
    if (!brand) return { primary: PLATFORM_PRIMARY, adjusted: false, platform: true }
    return { primary: brand.light.bold, adjusted: brand.isAdjusted, platform: false }
}

/** Variáveis da marca para o `style` de um contêiner com `data-brand` (layout da empresa, prévia do cadastro). */
export function companyThemeStyle(colors: CompanyColors | null | undefined): CSSProperties {
    return brandStyle(colors?.primaria ?? "") as CSSProperties
}

/**
 * A mesma marca como regra no `<html>`, para valer também no que é renderizado direto no `<body>` (diálogos,
 * popovers, tooltips, toasts). Os valores são só hex calculados pelo whitelabel, nunca o texto digitado.
 */
export function companyThemeCss(colors: CompanyColors | null | undefined): string {
    return brandCss(colors?.primaria ?? "", ":root[data-brand]")
}
