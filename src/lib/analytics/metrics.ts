import type { ProductOperation } from "./operations"

type Send = "whatsapp_meta" | "whatsapp_web"
type Operation = ProductOperation | Send | "ads_origem" | "ads_origem_retomada" | "ads_conversao" | "ads_lead_ads" | "api_read" | "api_write" | "webhook" | "mcp" | "auth"
type Outcome = "success" | "redirect" | "rejected" | "error" | "aborted"
/** Motivos fixos de uma oportunidade criada pelo WhatsApp ficar sem origem identificada (ZC-93). */
const ORIGIN_ABSENCES = ["sem_metadados", "sem_autorizacao", "nao_confirmada", "anunciante_nao_confirmado", "coleta_desligada", "falha"] as const
export type OriginAbsence = (typeof ORIGIN_ABSENCES)[number]
/** Conversões do Marketing (ZC-95): categorias fixas, sem nome de evento, id ou empresa. */
const CONVERSION_RESULTS = ["simulado", "bloqueado", "duplicado", "falha"] as const
type ConversionResult = (typeof CONVERSION_RESULTS)[number]
type ConversionOutcome = Exclude<ConversionResult, "duplicado">
/** Formulários da Meta (ZC-96): fatos e pendências, uma vez por transição gravada. */
const LEAD_ADS_FACTS = ["recebido", "consultado", "criado", "reaproveitado", "recuperado", "acesso", "mapeamento", "identificacao", "destino", "opt_out", "temporaria", "expirado"] as const
export type LeadAdsFact = (typeof LEAD_ADS_FACTS)[number]
const DELAY_LIMITS = [30, 60, 120, 300, 900, 3600, 21_600, 86_400]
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

    private readonly conversionFacts = new Map<ConversionResult, number>()
    private readonly conversionAttempts = new Map<ConversionOutcome, number>()
    private readonly conversionDelay = { count: 0, sum: 0, buckets: DELAY_LIMITS.map(() => 0) }

    private readonly leadAdsFacts = new Map<LeadAdsFact, number>()
    private readonly leadAdsDelay = { count: 0, sum: 0, buckets: DELAY_LIMITS.map(() => 0) }

    countLeadAds(fact: LeadAdsFact): void {
        this.leadAdsFacts.set(fact, (this.leadAdsFacts.get(fact) ?? 0) + 1)
    }

    observeLeadAdsDelay(seconds: number): void {
        this.leadAdsDelay.count++
        this.leadAdsDelay.sum += seconds
        DELAY_LIMITS.forEach((limit, i) => {
            if (seconds <= limit) this.leadAdsDelay.buckets[i]++
        })
    }

    countConversionFact(result: ConversionResult): void {
        this.conversionFacts.set(result, (this.conversionFacts.get(result) ?? 0) + 1)
    }

    countConversionAttempt(result: ConversionOutcome): void {
        this.conversionAttempts.set(result, (this.conversionAttempts.get(result) ?? 0) + 1)
    }

    observeConversionDelay(seconds: number): void {
        this.conversionDelay.count++
        this.conversionDelay.sum += seconds
        DELAY_LIMITS.forEach((limit, i) => {
            if (seconds <= limit) this.conversionDelay.buckets[i]++
        })
    }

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
        lines.push("# TYPE zaturno_ads_conversao_fatos_total counter")
        for (const result of CONVERSION_RESULTS) lines.push(`zaturno_ads_conversao_fatos_total{resultado="${result}"} ${this.conversionFacts.get(result) ?? 0}`)
        lines.push("# TYPE zaturno_ads_conversao_tentativas_total counter")
        for (const result of CONVERSION_RESULTS) if (result !== "duplicado") lines.push(`zaturno_ads_conversao_tentativas_total{modo="simulacao",resultado="${result}"} ${this.conversionAttempts.get(result) ?? 0}`)
        lines.push("# TYPE zaturno_ads_lead_ads_total counter")
        for (const fact of LEAD_ADS_FACTS) lines.push(`zaturno_ads_lead_ads_total{resultado="${fact}"} ${this.leadAdsFacts.get(fact) ?? 0}`)
        for (const [name, delay] of [["zaturno_ads_conversao_atraso_seconds", this.conversionDelay], ["zaturno_ads_lead_ads_funil_seconds", this.leadAdsDelay]] as const) {
            lines.push(`# TYPE ${name} histogram`)
            DELAY_LIMITS.forEach((limit, i) => lines.push(`${name}_bucket{le="${limit}"} ${delay.buckets[i]}`))
            lines.push(`${name}_bucket{le="+Inf"} ${delay.count}`, `${name}_sum ${delay.sum}`, `${name}_count ${delay.count}`)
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

/** A medição nunca interrompe a rotina: o fato já está gravado. */
function measured(run: (metrics: Metrics) => void): void {
    try {
        if (runtime.zaturnoMetrics) run(runtime.zaturnoMetrics)
    } catch {
        // Sem a métrica, o processamento segue.
    }
}

const CONVERSION_OUTCOMES: Record<ConversionOutcome, Outcome> = { simulado: "success", bloqueado: "rejected", falha: "error" }

/** ZC-95: uma observação por ocorrência avaliada (ou esgotada), depois de gravar. Retentativa não conta o fato de novo. */
export function observeConversion(outcome: ConversionOutcome, seconds: number, happenedAt: Date): void {
    measured((metrics) => {
        metrics.observe("ads_conversao", CONVERSION_OUTCOMES[outcome], seconds)
        metrics.countConversionFact(outcome)
        metrics.observeConversionDelay(secondsSince(happenedAt))
    })
}

/** Cada execução do avaliador, inclusive as que falham e se repetem. */
export function observeConversionAttempt(outcome: ConversionOutcome): void {
    measured((metrics) => metrics.countConversionAttempt(outcome))
}

/** Fato comercial repetido (voltar à coluna, por exemplo) que já tinha ocorrência. */
export function observeDuplicatedFact(): void {
    measured((metrics) => metrics.countConversionFact("duplicado"))
}

export function countLeadAds(fact: LeadAdsFact): void {
    measured((metrics) => metrics.countLeadAds(fact))
}

/** Primeira resolução comercial de uma submissão: segundos entre o recebimento e o funil. */
export function observeLeadAdsOpportunity(criado: boolean, seconds: number): void {
    measured((metrics) => {
        metrics.observe("ads_lead_ads", "success", seconds)
        metrics.countLeadAds(criado ? "criado" : "reaproveitado")
        metrics.observeLeadAdsDelay(seconds)
    })
}
