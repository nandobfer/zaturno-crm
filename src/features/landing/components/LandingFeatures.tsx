import { Card } from "@/components/zaturno/card"
import type { LandingFeatureIcon } from "../constants"
import { LANDING_ICONS } from "./landing-icons"
import { LandingSection } from "./LandingSection"
import { RevealItem, RevealList } from "./Reveal"

export interface LandingFeaturesContent {
    chamada: string
    titulo: string
    descricao: string
    itens: { id: string; icone: LandingFeatureIcon; titulo: string; texto: string }[]
}

/** Recursos: um bloco por benefício, com ícone, título e uma frase. Também serve aos recursos das páginas dos agentes. */
export function LandingFeatures({ content, id = "recursos", label = "Recursos" }: { content: LandingFeaturesContent; id?: string; label?: string }) {
    return (
        <LandingSection id={id} eyebrow={content.chamada} title={content.titulo} description={content.descricao}>
            <RevealList className="grid gap-300 sm:grid-cols-2 lg:grid-cols-3" label={label}>
                {content.itens.map((item) => {
                    const Icon = LANDING_ICONS[item.icone]
                    return (
                        <RevealItem key={item.id} className="h-full">
                            <Card className="h-full bg-surface-raised/70 backdrop-blur-sm">
                                <span aria-hidden className="inline-flex size-600 items-center justify-center rounded-200 bg-brand-subtlest text-icon-brand">
                                    <Icon className="size-icon-md" />
                                </span>
                                <h3 className="text-heading-medium text-default">{item.titulo}</h3>
                                <p className="text-body text-subtle">{item.texto}</p>
                            </Card>
                        </RevealItem>
                    )
                })}
            </RevealList>
        </LandingSection>
    )
}
