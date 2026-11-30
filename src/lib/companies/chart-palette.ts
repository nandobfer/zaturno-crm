import type { CSSProperties } from "react"
import { chartPalette } from "@nandobfer/integracoes/tema"
import { resolveTheme, type CompanyColors } from "./theme"

/**
 * Paleta dos gráficos (`--chart-1..6`), sempre gerada da cor da marca da empresa: a própria cor
 * primeiro e depois tons vizinhos, alternando luminosidade para as fatias se distinguirem.
 */

const HEX = /^#[0-9a-f]{6}$/i

/** Seis cores a partir da cor da marca (`chartPalette` do módulo `/tema` da lib, ZC-79). */
export function brandChartPalette(colors: CompanyColors | null | undefined): string[] {
    return chartPalette(resolveTheme(colors).primary)
}

/** Variáveis CSS `--chart-1..6` para o contêiner do dashboard (só cores `#rrggbb`: sem injeção de CSS). */
export function chartPaletteStyle(palette: readonly string[]): CSSProperties {
    return Object.fromEntries(palette.filter((color) => HEX.test(color)).map((color, index) => [`--chart-${index + 1}`, color])) as CSSProperties
}

/**
 * `--chart-*` do dashboard de uma empresa: com cor própria, a paleta dela; sem cor válida, nada — o contêiner herda a
 * paleta do `<html>`, que é a do tema salvo da plataforma (integração Tema), e não a de fábrica.
 */
export function companyChartStyle(colors: CompanyColors | null | undefined): CSSProperties {
    return resolveTheme(colors).platform ? {} : chartPaletteStyle(brandChartPalette(colors))
}
