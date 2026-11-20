/**
 * Tema de cada pessoa (#186): Padrão, Claro ou Escuro, guardado neste navegador (cookie `sp-theme-mode`, o
 * mesmo do DS) e lido no servidor para a página já abrir no tema certo, sem piscar.
 */

import { defaultThemeMode, isThemeMode, themeModeColorScheme, type ThemeMode } from "@/lib/zaturno/theme-mode"

/**
 * Temas que a pessoa pode escolher. O Escuro fica de fora até as telas estarem no DS (#191): com cor fixa,
 * várias ficariam ilegíveis. Para liberar, acrescente "dark" aqui.
 */
export const AVAILABLE_THEME_MODES: readonly ThemeMode[] = ["default", "light"]

/** Valor do cookie → tema válido e disponível; qualquer outra coisa vira o Padrão. */
export function resolveThemeMode(value: string | undefined): ThemeMode {
    return isThemeMode(value) && AVAILABLE_THEME_MODES.includes(value) ? value : defaultThemeMode
}

/** Atributos do `<html>` para o tema: o mesmo que `applyThemeMode` do DS faz no navegador. */
export function themeModeAttributes(mode: ThemeMode) {
    const scheme = themeModeColorScheme[mode]
    return { "data-theme-mode": mode, "data-theme": scheme, style: { colorScheme: scheme } } as const
}
