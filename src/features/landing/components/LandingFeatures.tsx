import { Bot, CalendarDays, ChartColumn, Megaphone, MessageCircle, SquareKanban, type LucideIcon } from "lucide-react"
import { Card } from "@/components/zaturno/card"
import { LANDING_FEATURES, type LandingFeatureIcon } from "../content"
import { LandingSection } from "./LandingSection"
import { RevealItem, RevealList } from "./Reveal"

const ICONS: Record<LandingFeatureIcon, LucideIcon> = { message: MessageCircle, kanban: SquareKanban, megaphone: Megaphone, bot: Bot, calendar: CalendarDays, chart: ChartColumn }

/** Recursos: um bloco por benefício, com ícone, título e uma frase. */
export function LandingFeatures() {
    return (
        <LandingSection id="recursos" eyebrow={LANDING_FEATURES.eyebrow} title={LANDING_FEATURES.title} description={LANDING_FEATURES.description}>
            <RevealList className="grid gap-300 sm:grid-cols-2 lg:grid-cols-3" label="Recursos">
                {LANDING_FEATURES.items.map((item) => {
                    const Icon = ICONS[item.icon]
                    return (
                        <RevealItem key={item.title} className="h-full">
                            <Card className="h-full bg-surface-raised/70 backdrop-blur-sm">
                                <span aria-hidden className="inline-flex size-600 items-center justify-center rounded-200 bg-brand-subtlest text-icon-brand">
                                    <Icon className="size-icon-md" />
                                </span>
                                <h3 className="text-heading-medium text-default">{item.title}</h3>
                                <p className="text-body text-subtle">{item.text}</p>
                            </Card>
                        </RevealItem>
                    )
                })}
            </RevealList>
        </LandingSection>
    )
}
