"use client"

import { AnimatedNumber } from "@/components/motion/AnimatedNumber"
import { cn } from "@/lib/utils"
import type { CampaignDispatchDto } from "../../types"
import { DispatchProgressBar } from "./DispatchProgressBar"

type Progress = NonNullable<CampaignDispatchDto["progresso"]>
type Metric = { label: string; value: number; tone?: "danger" | "primary" }

const pct = (part: number, total: number) => (total > 0 ? Math.min(100, Math.round((part / total) * 100)) : 0)

function MetricGroup({ title, total, metrics }: { title: string; total: number; metrics: Metric[] }) {
    return (
        <div className="space-y-2">
            <h3 className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">{title}</h3>
            <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {metrics.map((metric) => (
                    <div key={metric.label} className="rounded-md border bg-background p-3">
                        <dt className="text-xs text-muted-foreground">{metric.label}</dt>
                        <dd className="flex items-baseline gap-1.5">
                            <AnimatedNumber value={metric.value} className={cn("font-mono text-xl font-semibold tabular-nums", metric.tone === "danger" && metric.value > 0 && "text-destructive", metric.tone === "primary" && "text-primary")} />
                            {metric.label !== "Total" && <span className="font-mono text-[11px] text-muted-foreground tabular-nums">{pct(metric.value, total)}%</span>}
                        </dd>
                    </div>
                ))}
            </dl>
        </div>
    )
}

/** Progresso do disparo em dois grupos: envio (total, enviados, pendentes, falhas) e resultado. */
export function DispatchMetrics({ progress: p, leads }: { progress: Progress; leads: number }) {
    const falhas = p.falhas + p.falhasAposEnvio
    const cancelados = p.cancelados + p.excluidos
    return (
        <div className="space-y-4">
            <DispatchProgressBar total={p.total} enviados={p.enviados} falhas={falhas} className="h-2.5" />
            <div className="grid gap-4 xl:grid-cols-2">
                <MetricGroup
                    title="Envio"
                    total={p.total}
                    metrics={[
                        { label: "Total", value: p.total },
                        { label: "Enviados", value: p.enviados },
                        { label: "Pendentes", value: p.pendentes + p.enviando },
                        { label: "Falhas", value: falhas, tone: "danger" },
                    ]}
                />
                <MetricGroup
                    title="Resultado"
                    total={p.total}
                    metrics={[
                        { label: "Entregues", value: p.entregues },
                        { label: "Lidas", value: p.lidas },
                        { label: "Respostas", value: p.respostas, tone: "primary" },
                        { label: "Leads", value: leads, tone: "primary" },
                    ]}
                />
            </div>
            {cancelados > 0 && (
                <p className="text-xs text-muted-foreground">
                    <AnimatedNumber value={cancelados} className="font-mono font-semibold tabular-nums" /> destinatário(s) cancelado(s) ou excluído(s) do disparo.
                </p>
            )}
        </div>
    )
}
