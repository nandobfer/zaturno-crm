import type { ProductOperation } from "./operations"

type Send = "whatsapp_meta" | "whatsapp_web"
type Operation = ProductOperation | Send | "ads_origem" | "ads_origem_retomada" | "api_read" | "api_write" | "webhook" | "mcp" | "auth"
type Outcome = "success" | "redirect" | "rejected" | "error" | "aborted"
/** Motivos fixos de uma oportunidade criada pelo WhatsApp ficar sem origem identificada (ZC-93). */
const ORIGIN_ABSENCES = ["sem_metadados", "sem_autorizacao", "nao_confirmada", "anunciante_nao_confirmado", "coleta_desligada", "falha"] as const
export type OriginAbsence = (typeof ORIGIN_ABSENCES)[number]
const LIMITS = [0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10, 30]

function newSeries() {
    return {
        outcomes: { success: 0, redirect: 0, rejected: 0, error: 0, aborted: 0 },
        count: 0,
        sum: 0,
        buckets: LIMITS.map(() => 0),
    }
}

/** Somente agregados de cardinalidade fixa. O processo não guarda requisições, conteúdo ou erros. */
export class Metrics {
    private readonly series = new Map<Operation, ReturnType<typeof newSeries>>()
    private readonly originAbsences = new Map<OriginAbsence, number>()

    countOriginAbsence(reason: OriginAbsence): void {
        this.originAbsences.set(reason, (this.originAbsences.get(reason) ?? 0) + 1)
    }

    observe(operation: Operation, outcome: Outcome, seconds: number): void {
        const series = this.series.get(operation) ?? newSeries()
        series.outcomes[outcome]++
        series.count++
        series.sum += seconds
        LIMITS.forEach((limit, i) => {
            if (seconds <= limit) series.buckets[i]++
        })
        this.series.set(operation, series)
    }

    render(): string {
        const memory = process.memoryUsage()
        const cpu = process.cpuUsage()
        const lines = [
            "# TYPE zaturno_process_cpu_seconds_total counter",
            `zaturno_process_cpu_seconds_total ${(cpu.user + cpu.system) / 1e6}`,
            "# TYPE zaturno_process_uptime_seconds gauge",
            `zaturno_process_uptime_seconds ${process.uptime()}`,
            "# TYPE zaturno_process_resident_memory_bytes gauge",
            `zaturno_process_resident_memory_bytes ${memory.rss}`,
            "# TYPE zaturno_heap_used_bytes gauge",
            `zaturno_heap_used_bytes ${memory.heapUsed}`,
            "# TYPE zaturno_heap_total_bytes gauge",
            `zaturno_heap_total_bytes ${memory.heapTotal}`,
            "# TYPE zaturno_operations_total counter",
        ]
        for (const [operation, series] of this.series) {
            for (const [outcome, count] of Object.entries(series.outcomes)) {
                lines.push(`zaturno_operations_total{operation="${operation}",outcome="${outcome}"} ${count}`)
            }
        }
        lines.push("# TYPE zaturno_ads_origem_ausente_total counter")
        for (const reason of ORIGIN_ABSENCES) lines.push(`zaturno_ads_origem_ausente_total{motivo="${reason}"} ${this.originAbsences.get(reason) ?? 0}`)
        const duration = "zaturno_operation_duration_seconds"
        lines.push(`# TYPE ${duration} histogram`)
        for (const [operation, series] of this.series) {
            const label = `operation="${operation}"`
            LIMITS.forEach((limit, i) => lines.push(`${duration}_bucket{${label},le="${limit}"} ${series.buckets[i]}`))
            lines.push(`${duration}_bucket{${label},le="+Inf"} ${series.count}`)
            lines.push(`${duration}_sum{${label}} ${series.sum}`, `${duration}_count{${label}} ${series.count}`)
        }
        return lines.join("\n") + "\n"
    }
}

// O instrumentation e as rotas podem vir de bundles diferentes do Next no mesmo processo.
export const runtime = globalThis as typeof globalThis & { zaturnoMetrics?: Metrics }

export async function measureSend<T extends { status: string }>(operation: Send, send: () => Promise<T>): Promise<T> {
    const metrics = runtime.zaturnoMetrics
    if (!metrics) return send()
    const start = performance.now()
    let outcome: Outcome = "error"
    try {
        const result = await send()
        if (result.status === "sent") outcome = "success"
        return result
    } finally {
        metrics.observe(operation, outcome, (performance.now() - start) / 1000)
    }
}

const secondsSince = (from: Date) => Math.max(0, (Date.now() - from.getTime()) / 1000)

/**
 * ZC-93: uma observação por oportunidade CRIADA pelo WhatsApp, da chegada da mensagem à origem disponível. `success` =
 * origem identificada (`absence` nulo); `error` = falha ao associar; `rejected` = os demais motivos, contados à parte.
 */
export function observeOrigin(absence: OriginAbsence | null, arrivedAt: Date): void {
    runtime.zaturnoMetrics?.observe("ads_origem", !absence ? "success" : absence === "falha" ? "error" : "rejected", secondsSince(arrivedAt))
    if (absence) runtime.zaturnoMetrics?.countOriginAbsence(absence)
}

/** Tentativas da rotina de retomar uma associação parada: medidas à parte do fato comercial. */
export function observeOriginRecovery(outcome: "success" | "error", arrivedAt: Date): void {
    runtime.zaturnoMetrics?.observe("ads_origem_retomada", outcome, secondsSince(arrivedAt))
}
