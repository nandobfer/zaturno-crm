import { LANDING_STEPS } from "../content"
import { LandingSection } from "./LandingSection"
import { RevealItem, RevealList } from "./Reveal"

/** Como funciona: três passos numerados. */
export function LandingSteps() {
    return (
        <LandingSection id="como-funciona" eyebrow={LANDING_STEPS.eyebrow} title={LANDING_STEPS.title}>
            <RevealList as="ol" className="grid gap-400 md:grid-cols-3" label="Passos">
                {LANDING_STEPS.items.map((step, index) => (
                    <RevealItem key={step.title} className="flex flex-col items-center gap-150 text-center">
                        <span aria-hidden className="inline-flex size-600 items-center justify-center rounded-circle bg-brand-bold text-heading-medium text-inverse">
                            {index + 1}
                        </span>
                        <h3 className="text-heading-medium text-default">{step.title}</h3>
                        <p className="max-w-xs text-body text-subtle">{step.text}</p>
                    </RevealItem>
                ))}
            </RevealList>
        </LandingSection>
    )
}
