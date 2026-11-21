/**
 * Acabamento da moldura de entrada medido na tela de referência (1600 × 900): campos de 58px com o ícone a 24px
 * da borda, botão de 60px com o degradê do neon para o verde mais escuro à direita.
 */
export const AUTH_FIELD = "[&>div]:h-[3.625rem] [&>div]:gap-4 [&>div]:rounded-lg [&>div]:px-6"

/** Botão principal neon com o degradê da referência; o texto escuro mantém 4,5:1 sobre o neon. */
export const AUTH_SUBMIT = "h-[3.75rem] rounded-[0.625rem] text-[1.0625rem] font-semibold not-disabled:hover:brightness-110"
export const AUTH_SUBMIT_STYLE = {
    backgroundImage: "linear-gradient(90deg, var(--sp-background-brand-bold), color-mix(in oklab, var(--sp-background-brand-bold), black 34%))",
} as const
