// Pictogramas (inclui © ® ™), bandeiras (indicadores regionais), seletor de emoji e keycap (1️⃣).
const EMOJI = /[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{FE0F}\u{20E3}]/u

/** Texto com emoji — recusado em campos de cadastro como razão social e nome fantasia (issue #138). */
export function hasEmoji(text: string): boolean {
    return EMOJI.test(text)
}
