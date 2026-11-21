import { Bot, CalendarDays, ChartColumn, Megaphone, MessageCircle, SquareKanban, type LucideIcon } from "lucide-react"
import { Card } from "@/components/zaturno/card"
import type { LandingFeatureIcon } from "../constants"
import type { LandingContent } from "../schemas"
import { LandingSection } from "./LandingSection"
import { RevealItem, RevealList } from "./Reveal"

const ICONS: Record<LandingFeatureIcon, LucideIcon> = { message: MessageCircle, kanban: SquareKanban, megaphone: Megaphone, bot: Bot, calendar: CalendarDays, chart: ChartColumn }

/** Recursos: um bloco por benefício, com ícone, título e uma frase. */
export function LandingFeatures({ content }: { content: LandingContent["recursos"] }) {
    return (
        <LandingSection id="recursos" eyebrow={content.chamada} title={content.titulo} description={content.descricao}>
            <RevealList className="grid gap-300 sm:grid-cols-2 lg:grid-cols-3" label="Recursos">
                {content.itens.map((item) => {
                    const Icon = ICONS[item.icone]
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
