import type { ReactNode } from "react"
import { cn } from "@/lib/utils"
import { LANDING_CONTAINER } from "./landing-layout"
import { Reveal } from "./Reveal"

/** Seção com âncora (`id`), sobretítulo, título `h2` e descrição, que aparece ao rolar. */
export function LandingSection({ id, eyebrow, title, description, className, children }: { id: string; eyebrow: string; title: string; description?: string; className?: string; children: ReactNode }) {
    return (
        <section id={id} aria-labelledby={`${id}-titulo`} className={cn("relative scroll-mt-1000 py-800 lg:py-1000", className)}>
            <div className={cn(LANDING_CONTAINER, "relative")}>
                <Reveal className="mx-auto flex max-w-2xl flex-col items-center gap-150 text-center">
                    <p className="eyebrow text-brand">{eyebrow}</p>
                    <h2 id={`${id}-titulo`} className="text-heading-xxlarge text-balance text-default sm:text-4xl">
                        {title}
                    </h2>
                    {description && <p className="text-body-large text-pretty text-subtle">{description}</p>}
                </Reveal>
                <div className="mt-600 lg:mt-800">{children}</div>
            </div>
        </section>
    )
}
