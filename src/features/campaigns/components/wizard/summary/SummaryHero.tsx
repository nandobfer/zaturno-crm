"use client"

import type { LucideIcon } from "lucide-react"
import { Building2, CalendarCheck2, Megaphone, Users } from "lucide-react"
import { AnimatedNumber } from "@/components/motion/AnimatedNumber"
import { cn } from "@/lib/utils"
import type { SchedulePlan } from "../../../utils/schedule-plan"
import { finishLabel } from "../schedule/plan/plan-format"

function Indicator({ icon: Icon, label, hint, children, muted }: { icon: LucideIcon; label: string; hint?: string; children: React.ReactNode; muted?: boolean }) {
    return (
        <div className="rounded-lg border bg-background p-3">
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Icon className="h-3.5 w-3.5 text-primary" aria-hidden /> {label}
            </div>
            <div className={cn("mt-1 truncate text-lg font-semibold tabular-nums leading-tight", muted && "text-sm font-normal text-muted-foreground")}>{children}</div>
            {hint && <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>}
        </div>
    )
}

interface SummaryHeroProps {
    nome: string
    objetivo?: string
    audience: { clientes: number; contatos: number }
    plan: SchedulePlan | null
}

/** Topo do resumo: nome e objetivo + contatos, clientes e término (números animados). */
export function SummaryHero({ nome, objetivo, audience, plan }: SummaryHeroProps) {
    return (
        <div className="space-y-3 rounded-lg border bg-muted/30 p-4">
            <div className="flex items-start gap-3">
                <span className="rounded-full bg-primary/10 p-2 text-primary">
                    <Megaphone className="h-5 w-5" aria-hidden />
                </span>
                <div className="min-w-0">
                    <p className="text-base font-semibold leading-tight" data-testid="summary-name">
                        {nome || <span className="text-muted-foreground">Campanha sem nome</span>}
                    </p>
                    {objetivo && <p className="mt-1 whitespace-pre-line text-sm text-muted-foreground">{objetivo}</p>}
                </div>
            </div>
            <div className="grid gap-2 sm:grid-cols-3">
                <Indicator icon={Users} label="Contatos">
                    <AnimatedNumber value={audience.contatos} />
                </Indicator>
                <Indicator icon={Building2} label="Clientes">
                    <AnimatedNumber value={audience.clientes} />
                </Indicator>
                <Indicator icon={CalendarCheck2} label="Término previsto" hint={plan && plan.dias.length > 0 ? `${plan.dias.length} ${plan.dias.length === 1 ? "dia útil" : "dias úteis"}` : undefined} muted={!plan?.terminoPrevisto}>
                    {plan?.terminoPrevisto ? <span className="capitalize">{finishLabel(plan.terminoPrevisto)}</span> : "Sem data de início"}
                </Indicator>
            </div>
        </div>
    )
}
