/**
 * Tema da plataforma Zaturno (integração "Tema", ZC-3): todas as cores saem de uma cor só, a primária.
 *
 * - Marca: no Escuro, a própria primária (o neon é preservado; só clareia se o texto escuro sobre ela não
 *   atingir 4,5:1); no Claro, a mesma matiz escurecida até 4,5:1 com o texto branco e com a superfície.
 * - Neutros (texto, ícones, bordas, fundos e superfícies dos dois temas): croma baixo, numa matiz vizinha
 *   à da primária, com luminosidades calibradas pela tela de referência do login (fundo #050E15 com o neon
 *   #29FA94). A matiz dos neutros e a do painel andam junto com a da primária (ver `hueShift`).
 * - Painel: o verde muito escuro da barra e do menu no tema Padrão (hub e administração) e o brilho da
 *   tela de entrada.
 *
 * Saída em variáveis `--zt-*`, lidas por `src/styles/zaturno/crm.css`. Só hex calculados entram no CSS.
 * Módulo puro: roda no servidor e no navegador (prévia da tela de administração).
 */

import { brandFromPair, brandValueNames, contrastRatio, hexToOklch, normalizeHex, oklchToHex, reachContrast, type BrandValues, type Oklch } from "@/lib/zaturno/whitelabel"
import { brandChartPalette } from "@/lib/companies/chart-palette"

/** Cor primária de fábrica: o verde neon da tela de referência. */
export const DEFAULT_PLATFORM_PRIMARY = "#29FA94"

/**
 * Distância (graus OKLCH) entre a matiz da primária e a dos neutros/painel, medida na referência (neon 155° →
 * neutros 235°, painel 193°). O desvio vale inteiro perto da matiz da referência e some à medida que a primária
 * se afasta dela (a 90° ou mais, os neutros ficam na própria matiz da primária), para uma primária azul ou
 * vermelha não ganhar neutros magenta ou oliva.
 */
const REFERENCE_HUE = 155
const NEUTRAL_HUE_SHIFT = 80
const PANEL_HUE_SHIFT = 38

function hueShift(primaryHue: number, shift: number): number {
    const delta = ((primaryHue - REFERENCE_HUE + 540) % 360) - 180
    return shift * Math.max(0, Math.cos((delta * Math.PI) / 180))
}
/** Abaixo deste croma a primária conta como cinza (neutros e painel perdem a matiz aos poucos). */
const ACHROMATIC_CHROMA = 0.06
/** Acima desta luminosidade, hovered e pressed do destaque escuro escurecem em vez de clarear. */
const LIGHTEST_TO_LIGHTEN = 0.8

type Tone = { l: number; c: number }

/** Neutros: [claro, escuro]. Luminosidade e croma; a matiz vem da primária. */
const NEUTRALS = {
    text: [{ l: 0.21, c: 0.012 }, { l: 0.97, c: 0.004 }],
    "text-subtle": [{ l: 0.42, c: 0.016 }, { l: 0.86, c: 0.01 }],
    "text-subtlest": [{ l: 0.53, c: 0.016 }, { l: 0.72, c: 0.015 }],
    "text-disabled": [{ l: 0.72, c: 0.01 }, { l: 0.43, c: 0.014 }],
    icon: [{ l: 0.21, c: 0.012 }, { l: 0.97, c: 0.004 }],
    "icon-subtle": [{ l: 0.53, c: 0.016 }, { l: 0.72, c: 0.015 }],
    border: [{ l: 0.915, c: 0.007 }, { l: 0.27, c: 0.017 }],
    "border-bold": [{ l: 0.86, c: 0.009 }, { l: 0.34, c: 0.017 }],
    "border-input": [{ l: 0.88, c: 0.009 }, { l: 0.31, c: 0.017 }],
    "background-neutral": [{ l: 0.962, c: 0.005 }, { l: 0.24, c: 0.017 }],
    "background-neutral-hovered": [{ l: 0.92, c: 0.007 }, { l: 0.29, c: 0.017 }],
    "background-neutral-subtle-hovered": [{ l: 0.962, c: 0.005 }, { l: 0.2, c: 0.018 }],
    "background-neutral-bold": [{ l: 0.53, c: 0.016 }, { l: 0.72, c: 0.015 }],
    "background-disabled": [{ l: 0.962, c: 0.005 }, { l: 0.2, c: 0.018 }],
    "elevation-surface": [{ l: 0.985, c: 0.003 }, { l: 0.158, c: 0.021 }],
    "elevation-surface-sunken": [{ l: 0.962, c: 0.005 }, { l: 0.13, c: 0.018 }],
    "elevation-surface-raised": [{ l: 1, c: 0 }, { l: 0.192, c: 0.018 }],
    "elevation-surface-overlay": [{ l: 1, c: 0 }, { l: 0.225, c: 0.018 }],
    "text-inverse": [{ l: 1, c: 0 }, { l: 0.158, c: 0.021 }],
} as const satisfies Record<string, readonly [Tone, Tone]>

export type NeutralToken = keyof typeof NEUTRALS
export const neutralTokens = Object.keys(NEUTRALS) as NeutralToken[]

export interface PlatformTheme {
    /** A primária como foi configurada (normalizada) ou a de fábrica. */
    primary: string
    /** O destaque de algum tema precisou mudar de luminosidade para atingir o contraste. */
    adjusted: boolean
    brand: { light: BrandValues; dark: BrandValues }
    neutrals: Record<NeutralToken, { light: string; dark: string }>
    /** Verde muito escuro da barra/menu (tema Padrão) e o brilho da entrada. */
    panel: { bg: string; glow: string }
    /** `--chart-1..6`, da mesma regra dos gráficos das empresas. */
    chart: string[]
}

const hue = (h: number) => ((h % 360) + 360) % 360

/** Tema completo a partir da primária. Cor inválida → a de fábrica. */
export function derivePlatformTheme(value: string | null | undefined): PlatformTheme {
    const primary = normalizeHex(value ?? "") ?? DEFAULT_PLATFORM_PRIMARY
    const base = hexToOklch(primary)
    const neutralHue = hue(base.h + hueShift(base.h, NEUTRAL_HUE_SHIFT))
    // Primária quase cinza: a matiz não significa nada, e os neutros e o painel ficam cinza também.
    const chroma = Math.min(1, base.c / ACHROMATIC_CHROMA)
    const tone = ({ l, c }: Tone): string => oklchToHex({ l, c: c * chroma, h: neutralHue })

    const neutrals = Object.fromEntries(
        neutralTokens.map((token) => {
            const [light, dark] = NEUTRALS[token]
            return [token, { light: tone(light), dark: tone(dark) }]
        }),
    ) as PlatformTheme["neutrals"]

    const darkRefs = [neutrals["text-inverse"].dark, neutrals["elevation-surface"].dark, neutrals["elevation-surface-raised"].dark]
    const boldDark: Oklch = reachContrast(base, darkRefs, 1)
    const boldLight: Oklch = reachContrast(base, [neutrals["text-inverse"].light, neutrals["elevation-surface"].light], -1)
    const lightHex = oklchToHex(boldLight)
    const darkHex = oklchToHex(boldDark)
    const pair = brandFromPair(lightHex, darkHex) ?? brandFromPair(DEFAULT_PLATFORM_PRIMARY, DEFAULT_PLATFORM_PRIMARY)!
    // Destaque muito claro (o neon): clarear mais não se vê e perde a cor; hovered e pressed escurecem.
    const darkStep = boldDark.l > LIGHTEST_TO_LIGHTEN ? -0.05 : 0.06
    const brand = {
        light: pair.light,
        dark: {
            ...pair.dark,
            "bold-hovered": oklchToHex({ ...boldDark, l: boldDark.l + darkStep }),
            "bold-pressed": oklchToHex({ ...boldDark, l: boldDark.l + 2 * darkStep }),
        },
    }

    const panelHue = hue(base.h + hueShift(base.h, PANEL_HUE_SHIFT))
    const panel = {
        bg: oklchToHex({ l: 0.215, c: 0.032 * chroma, h: panelHue }),
        glow: oklchToHex({ l: 0.26, c: 0.05 * chroma, h: panelHue }),
    }

    return {
        primary,
        adjusted: brand.dark.bold !== primary,
        brand,
        neutrals,
        panel,
        chart: brandChartPalette({ primaria: brand.light.bold }),
    }
}

/** As variáveis `--zt-*` do tema (nome → hex). */
export function platformThemeVars(theme: PlatformTheme): Record<string, string> {
    const vars: Record<string, string> = {}
    for (const token of neutralTokens) {
        vars[`--zt-${token}-light`] = theme.neutrals[token].light
        vars[`--zt-${token}-dark`] = theme.neutrals[token].dark
    }
    for (const name of brandValueNames) {
        vars[`--zt-brand-${name}-light`] = theme.brand.light[name]
        vars[`--zt-brand-${name}-dark`] = theme.brand.dark[name]
    }
    vars["--zt-panel"] = theme.panel.bg
    vars["--zt-panel-glow"] = theme.panel.glow
    theme.chart.forEach((color, index) => {
        vars[`--chart-${index + 1}`] = color
    })
    return vars
}

const SAFE_NAME = /^--(zt-[a-z-]+|chart-[1-6])$/
const SAFE_HEX = /^#[0-9a-f]{6}$/i

/**
 * Regra CSS com o tema, para o `<style>` do layout raiz. `:root:root` vence o padrão de `crm.css`
 * (`:root`) sem depender da ordem; só o `<html>` declara as `--zt-*`, então nada mais disputa.
 */
export function platformThemeCss(theme: PlatformTheme): string {
    const body = Object.entries(platformThemeVars(theme))
        .filter(([name, hex]) => SAFE_NAME.test(name) && SAFE_HEX.test(hex))
        .map(([name, hex]) => `${name}: ${hex};`)
        .join(" ")
    return `:root:root { ${body} }`
}

/** Para a prévia: o contraste do destaque de cada tema com o texto que fica sobre ele. */
export function platformThemeContrast(theme: PlatformTheme) {
    return {
        light: contrastRatio(theme.brand.light.bold, theme.neutrals["text-inverse"].light),
        dark: contrastRatio(theme.brand.dark.bold, theme.neutrals["text-inverse"].dark),
    }
}
