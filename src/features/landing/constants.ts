/** Página de apresentação e integração "Landing Page" (ZC-14). Módulo PURO: tela e servidor. */

/** Seções que podem ser reordenadas e escondidas. Topo e início ficam sempre no alto; o rodapé, sempre no fim. */
export const LANDING_SECTION_IDS = ["recursos", "como-funciona", "planos", "convite"] as const
export type LandingSectionId = (typeof LANDING_SECTION_IDS)[number]

export const LANDING_SECTION_LABELS: Record<LandingSectionId, string> = {
    recursos: "Recursos",
    "como-funciona": "Como funciona",
    planos: "Planos",
    convite: "Convite final",
}

/** Ícones que um recurso pode usar (lista fixa). */
export const LANDING_FEATURE_ICONS = ["message", "kanban", "megaphone", "bot", "calendar", "chart"] as const
export type LandingFeatureIcon = (typeof LANDING_FEATURE_ICONS)[number]

export const LANDING_FEATURE_ICON_LABELS: Record<LandingFeatureIcon, string> = {
    message: "Conversa",
    kanban: "Funil",
    megaphone: "Campanha",
    bot: "Assistente",
    calendar: "Agenda",
    chart: "Gráfico",
}

/** Limites das listas e dos textos. */
export const LANDING_LIMITS = {
    features: { min: 1, max: 9 },
    steps: { min: 1, max: 6 },
    highlights: { min: 0, max: 5 },
    seoTitle: 70,
    seoDescription: 160,
    label: 40,
    title: 120,
    text: 400,
    notes: 500,
} as const

export const LANDING_UNCHANGED_MESSAGE = "O conteúdo é igual ao da versão vigente."
export const LANDING_CONFLICT_MESSAGE = "Outra versão foi publicada ao mesmo tempo. Recarregue e revise."

/** Evento no canal `private-integration-landing` (payload `{ versao }`). */
export const LANDING_PUBLISHED_EVENT = "landing-published"
