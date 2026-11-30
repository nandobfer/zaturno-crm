/**
 * Tema da plataforma Zaturno (integração "Tema", ZC-3): todas as cores saem de uma cor só, a primária.
 *
 * O cálculo é o `deriveTheme` do módulo `/tema` da `@nandobfer/integracoes` (extraído daqui na v0.11.0, ZC-79), com
 * a cor de fábrica e o desvio de matiz do Zaturno: neon 155° → neutros azulados (+80°) e painel (+38°). Aqui só se
 * mantém a saída em `--zt-*`, as variáveis lidas por `src/styles/zaturno/crm.css`. Só hex calculados entram no CSS.
 * Módulo puro: roda no servidor e no navegador (prévia da tela de administração).
 */

import { deriveTheme, themeContrast, themeVars, type DerivedTheme, type ThemeHueShift } from "@nandobfer/integracoes/tema"

/** Cor primária de fábrica: o verde neon da tela de referência. */
export const DEFAULT_PLATFORM_PRIMARY = "#29FA94"

/** Desvio de matiz dos neutros e do painel do Zaturno (o mesmo no layout, na prévia e no aviso de ajuste do editor). */
export const PLATFORM_HUE_SHIFT = { reference: 155, neutral: 80, panel: 38 } as const satisfies ThemeHueShift

export type PlatformTheme = DerivedTheme

/** Tema completo a partir da primária. Cor inválida → a de fábrica. */
export function derivePlatformTheme(value: string | null | undefined): PlatformTheme {
    return deriveTheme(value, { defaultPrimary: DEFAULT_PLATFORM_PRIMARY, hueShift: PLATFORM_HUE_SHIFT })
}

/** As variáveis `--zt-*` do tema (nome → hex) e as `--chart-1..6`: as `--tema-*` da lib com o prefixo do Zaturno. */
export function platformThemeVars(theme: PlatformTheme): Record<string, string> {
    return Object.fromEntries(Object.entries(themeVars(theme)).map(([name, hex]) => [name.replace(/^--tema-/, "--zt-"), hex]))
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
export const platformThemeContrast = themeContrast
