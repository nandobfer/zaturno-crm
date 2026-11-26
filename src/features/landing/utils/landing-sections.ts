import type { LandingSectionId } from "../constants"
import type { LandingContent } from "../schemas"

/** Item do menu do topo: âncora da própria página (`#id`). */
export interface LandingNavItem {
    id: string
    label: string
    href: string
}

/** Seções do meio da página na ordem publicada, só as visíveis. Planos some também sem plano ativo. */
export function visibleLandingSections(secoes: LandingContent["secoes"], { hasPlans }: { hasPlans: boolean }): LandingSectionId[] {
    return secoes.filter((section) => section.visivel && (section.id !== "planos" || hasPlans)).map((section) => section.id)
}

/** Âncoras do topo: as seções visíveis, na mesma ordem, com o nome no menu (o convite final não tem âncora). */
export function landingNavItems(content: LandingContent, { hasPlans }: { hasPlans: boolean }): LandingNavItem[] {
    const labels: Record<Exclude<LandingSectionId, "convite">, string> = {
        recursos: content.recursos.rotuloMenu,
        "como-funciona": content.passos.rotuloMenu,
        planos: content.planos.rotuloMenu,
    }
    return visibleLandingSections(content.secoes, { hasPlans })
        .filter((id): id is Exclude<LandingSectionId, "convite"> => id !== "convite")
        .map((id) => ({ id, label: labels[id], href: `#${id}` }))
}
