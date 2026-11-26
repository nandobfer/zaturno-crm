import { cn } from "@/lib/utils"
import type { LandingFeatureIcon } from "../constants"
import { LANDING_ICONS } from "./landing-icons"
import { LandingSection } from "./LandingSection"
import { RevealItem, RevealList } from "./Reveal"

export interface LandingStepsContent {
    chamada: string
    titulo: string
    itens: { id: string; titulo: string; texto: string; icone?: LandingFeatureIcon }[]
}

/** Como funciona: passos numerados; com ícone (páginas dos agentes), o ícone toma o lugar do número. */
export function LandingSteps({ content, gridClassName = "md:grid-cols-3" }: { content: LandingStepsContent; gridClassName?: string }) {
    return (
        <LandingSection id="como-funciona" eyebrow={content.chamada} title={content.titulo}>
            <RevealList as="ol" className={cn("grid gap-400", gridClassName)} label="Passos">
                {content.itens.map((step, index) => {
                    const Icon = step.icone ? LANDING_ICONS[step.icone] : null
                    return (
                        <RevealItem key={step.id} className="flex flex-col items-center gap-150 text-center">
                            <span aria-hidden className="inline-flex size-600 items-center justify-center rounded-circle bg-brand-bold text-heading-medium text-inverse">
                                {Icon ? <Icon className="size-icon-md" /> : index + 1}
                            </span>
                            <h3 className="text-heading-medium text-default">
                                {Icon && <span className="sr-only">{index + 1}. </span>}
                                {step.titulo}
                            </h3>
                            <p className="max-w-xs text-body text-subtle">{step.texto}</p>
                        </RevealItem>
                    )
                })}
            </RevealList>
        </LandingSection>
    )
}
