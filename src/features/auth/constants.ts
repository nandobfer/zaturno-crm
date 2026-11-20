/** Textos e fotos da tela de login (#187). Sempre a marca Zaturno: o login não revela empresa nenhuma. */

export const AUTH_COPY = {
    frase: ["Pessoas certas.", "Vendas reais."],
    assinatura: ["Dados em movimento", "para grandes conquistas."],
} as const

export interface AuthSlide {
    src: string
    /** Segmento mostrado na foto (só para quem mantém a lista; a foto é decorativa). */
    segmento: string
}

/** Fotos dos segmentos do grupo, na ordem do carrossel. */
export const AUTH_SLIDES: readonly AuthSlide[] = [
    { src: "/login/agronegocio.webp", segmento: "Agronegócio" },
    { src: "/login/maquinas-agricolas.webp", segmento: "Máquinas agrícolas" },
    { src: "/login/transporte.webp", segmento: "Transporte" },
    { src: "/login/portos-e-logistica.webp", segmento: "Portos e logística" },
    { src: "/login/industria.webp", segmento: "Indústria" },
]

/** Troca de foto a cada 6 segundos. */
export const AUTH_SLIDE_INTERVAL_MS = 6000
