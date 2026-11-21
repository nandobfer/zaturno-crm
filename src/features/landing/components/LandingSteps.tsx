import type { LandingContent } from "../schemas"
import { LandingSection } from "./LandingSection"
import { RevealItem, RevealList } from "./Reveal"

/** Como funciona: passos numerados. */
export function LandingSteps({ content }: { content: LandingContent["passos"] }) {
    return (
        <LandingSection id="como-funciona" eyebrow={content.chamada} title={content.titulo}>
            <RevealList as="ol" className="grid gap-400 md:grid-cols-3" label="Passos">
                {content.itens.map((step, index) => (
                    <RevealItem key={step.id} className="flex flex-col items-center gap-150 text-center">
                        <span aria-hidden className="inline-flex size-600 items-center justify-center rounded-circle bg-brand-bold text-heading-medium text-inverse">
                            {index + 1}
                        </span>
                        <h3 className="text-heading-medium text-default">{step.titulo}</h3>
                        <p className="max-w-xs text-body text-subtle">{step.texto}</p>
                    </RevealItem>
                ))}
            </RevealList>
        </LandingSection>
    )
}
