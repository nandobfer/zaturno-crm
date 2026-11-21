import type { CSSProperties } from "react"
import { resolveTheme, type CompanyColors } from "./theme"

/**
 * Paleta dos gráficos (`--chart-1..6`), sempre gerada da cor da marca da empresa: a própria cor
 * primeiro e depois tons vizinhos, alternando luminosidade para as fatias se distinguirem.
 */

const HEX = /^#[0-9a-f]{6}$/i

function hexToHsl(hex: string): [number, number, number] {
    const value = parseInt(hex.slice(1), 16)
    const [r, g, b] = [(value >> 16) & 255, (value >> 8) & 255, value & 255].map((v) => v / 255) as [number, number, number]
    const max = Math.max(r, g, b)
    const min = Math.min(r, g, b)
    const l = (max + min) / 2
    if (max === min) return [0, 0, l * 100]
    const d = max - min
    const s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
    const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4
    return [h * 60, s * 100, l * 100]
}

function hslToHex(h: number, s: number, l: number): string {
    const hue = ((h % 360) + 360) % 360
    const sat = Math.min(100, Math.max(0, s)) / 100
    const lig = Math.min(100, Math.max(0, l)) / 100
    const k = (n: number) => (n + hue / 30) % 12
    const a = sat * Math.min(lig, 1 - lig)
    const f = (n: number) => lig - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)))
    return `#${[f(0), f(8), f(4)].map((v) => Math.round(v * 255).toString(16).padStart(2, "0")).join("")}`
}

/** Seis cores a partir da cor da marca (tons vizinhos no círculo cromático, luminosidade alternada). */
export function brandChartPalette(colors: CompanyColors | null | undefined): string[] {
    const primary = resolveTheme(colors).primary.toLowerCase()
    const [h, s, l] = hexToHsl(primary)
    // Marca quase cinza: dá saturação mínima aos vizinhos para não virar tudo cinza.
    const sat = Math.max(s, 45)
    const mid = Math.min(Math.max(l, 38), 58)
    const steps: Array<[number, number, number]> = [
        [40, sat * 0.9, mid + 10],
        [-40, sat * 0.85, mid - 6],
        [0, sat * 0.6, mid + 22],
        [80, sat * 0.75, mid + 4],
        [-90, sat * 0.7, mid + 14],
    ]
    return [primary, ...steps.map(([dh, ds, dl]) => hslToHex(h + dh, ds, dl))]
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
