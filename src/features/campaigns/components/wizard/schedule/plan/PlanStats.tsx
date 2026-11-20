"use client"

import type { LucideIcon } from "lucide-react"
import { Clock3, Gauge, ShieldCheck } from "lucide-react"
import { AnimatedNumber } from "@/components/motion/AnimatedNumber"
import { cn } from "@/lib/utils"
import type { SchedulePlan } from "../../../../utils/schedule-plan"

function Stat({ icon: Icon, label, hint, highlight, children }: { icon: LucideIcon; label: string; hint: string; highlight?: boolean; children: React.ReactNode }) {
    return (
        <div className={cn("rounded-lg border bg-background p-3 transition-colors", highlight && "border-primary/50 bg-primary/5")}>
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Icon className={cn("h-3.5 w-3.5", highlight ? "text-primary" : "text-muted-foreground")} aria-hidden />
                {label}
            </div>
            <div className="mt-1 text-lg font-semibold tabular-nums leading-tight">{children}</div>
            <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>
        </div>
    )
}

/** Capacidade da janela, limite de 24 h do número na Meta (destaca o que prevalece) e intervalo. */
export function PlanStats({ plan, porMinuto }: { plan: SchedulePlan; porMinuto: number }) {
    const seconds = 60 / Math.max(1, porMinuto)
    return (
        <div className="grid gap-2 sm:grid-cols-3">
            <Stat icon={Clock3} label="Janela comporta" hint={`por dia, ${plan.janelaEfetiva.de}–${plan.janelaEfetiva.ate}`} highlight={plan.limitante === "janela"}>
                <AnimatedNumber value={plan.capacidadeDiaria} />
            </Stat>
            <Stat
                icon={ShieldCheck}
                label="Canal aceita"
                hint={plan.limiteDiario === null ? "por 24 h" : "destinatários por 24 h"}
                highlight={plan.limitante === "limite_diario"}
            >
                {plan.limiteDiario === null ? <span data-testid="plan-channel-limit">Sem limite</span> : <AnimatedNumber value={plan.limiteDiario} className="tabular-nums" />}
            </Stat>
            <Stat icon={Gauge} label="Intervalo" hint="entre uma mensagem e outra">
                <AnimatedNumber value={seconds} formatter={(value) => `${value.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} s`} />
            </Stat>
        </div>
    )
}
