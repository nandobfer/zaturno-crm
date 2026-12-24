import type { ProductOperation } from "./operations"

type Send = "whatsapp_meta" | "whatsapp_web"
type Operation = ProductOperation | Send | "api_read" | "api_write" | "webhook" | "mcp" | "auth"
type Outcome = "success" | "redirect" | "rejected" | "error" | "aborted"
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
