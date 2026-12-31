import type { ProductOperation } from "./operations"

type Send = "whatsapp_meta" | "whatsapp_web"
type Operation = ProductOperation | Send | "ads_painel" | "ads_reconciliacao" | "ads_origem" | "ads_origem_retomada" | "ads_conversao" | "ads_google" | "ads_lead_ads" | "ads_formulario" | "ads_formulario_retomada" | "ads_meta_whatsapp" | "ads_meta_web" | "ads_conversion_leads" | "ads_referencia" | "api_read" | "api_write" | "webhook" | "mcp" | "auth"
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
/** Meta Ads — WhatsApp (ZC-100): categorias fixas. */
type MetaOutcome = "aceito" | "simulado" | "aguardando" | "bloqueado" | "expirado" | "incerto" | "falha"
const META_OUTCOMES: readonly MetaOutcome[] = ["aceito", "simulado", "aguardando", "bloqueado", "expirado", "incerto", "falha"]
type MetaBlock = "comprovacao" | "autorizacao" | "vinculo" | "origem" | "evidencia" | "duplicidade" | "configuracao"
type MetaHttp = "aceito" | "falha" | "incerto"
/** Meta Ads (ZC-99): categorias fixas. */
const WEB_FAILURES = ["recusado", "limite", "rede", "sem_confirmacao", "credencial_invalida", "permissao_negada", "associacao_invalida"] as const
/** Google Ads (ZC-98): categorias fixas, sem conta, ação, id ou empresa. */
const GOOGLE_RESULTS = ["simulado", "validado", "processado", "processado_avisos", "bloqueado", "expirado", "incerto", "falha", "aceito", "aguardando"] as const
export type GoogleResult = (typeof GOOGLE_RESULTS)[number]
const GOOGLE_FACTS = ["processado", "processado_avisos", "bloqueado", "expirado", "incerto", "falha"] as const satisfies readonly GoogleResult[]
export type GoogleFactResult = (typeof GOOGLE_FACTS)[number]
const GOOGLE_CALLS = ["envio", "validacao", "consulta", "descoberta"] as const
type GoogleCall = (typeof GOOGLE_CALLS)[number]
const GOOGLE_CALL_RESULTS = ["success", "rejected", "error"] as const
type GoogleCallResult = (typeof GOOGLE_CALL_RESULTS)[number]
/** Formulários dos sites (ZC-94): categorias fixas, sem site, campo ou empresa. */
const FORM_RESULTS = ["nova", "reaproveitada", "pendente", "bloqueada"] as const
export type FormResult = (typeof FORM_RESULTS)[number]
const FORM_REJECTIONS = ["validacao", "configuracao", "credencial", "abuso"] as const
export type FormRejection = (typeof FORM_REJECTIONS)[number]
const FORM_PENDING_REASONS = ["sem_celular", "telefone_fixo", "numero_em_varios_cadastros", "contato_arquivado", "filial_invalida", "etapa_invalida", "falha_processamento"] as const
export type FormPendingReason = (typeof FORM_PENDING_REASONS)[number]
/** Referência do site no WhatsApp (ZC-97): categorias fixas. As quatro últimas são recusas da rota de emissão. */
const REFERENCE_REJECTIONS = ["invalida", "ambigua", "vencida", "utilizada", "bloqueada", "destino_divergente", "inelegivel", ...FORM_REJECTIONS] as const
export type ReferenceRejection = (typeof REFERENCE_REJECTIONS)[number]
const REFERENCE_ATTEMPTS = ["vinculada", "repetida", "sem_vinculo", "falha"] as const
type ReferenceAttempt = (typeof REFERENCE_ATTEMPTS)[number]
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
    readonly marketingPanel=new Map<string,number>()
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

    private readonly meta = new Map<string, number>()
    private readonly metaDelay = { count: 0, sum: 0, buckets: DELAY_LIMITS.map(() => 0) }

    /** `series` = nome e rótulos já montados com categorias fixas. */
    countMeta(series: string): void {
        this.meta.set(series, (this.meta.get(series) ?? 0) + 1)
    }

    observeMetaDelay(seconds: number): void {
        this.metaDelay.count++
        this.metaDelay.sum += seconds
        DELAY_LIMITS.forEach((limit, i) => {
            if (seconds <= limit) this.metaDelay.buckets[i]++
        })
    }

    private readonly web = new Map<string, number>()
    private readonly webDelay = { count: 0, sum: 0, buckets: DELAY_LIMITS.map(() => 0) }

    /** `series` = nome e rótulos já montados com categorias fixas. */
    countWeb(series: string): void {
        this.web.set(series, (this.web.get(series) ?? 0) + 1)
    }

    observeWebDelay(seconds: number): void {
        this.webDelay.count++
        this.webDelay.sum += seconds
        DELAY_LIMITS.forEach((limit, i) => {
            if (seconds <= limit) this.webDelay.buckets[i]++
        })
    }

    private renderWeb(): string[] {
        const lines: string[] = []
        for (const name of ["fatos", "tentativas", "http", "sinais_ausentes", "falhas", "chave_comum"]) {
            const metric = `zaturno_ads_meta_web_${name}_total`
            lines.push(`# TYPE ${metric} counter`)
            for (const [series, count] of this.web) if (series.startsWith(`${name}{`)) lines.push(`${metric}${series.slice(name.length)} ${count}`)
        }
        lines.push("# TYPE zaturno_ads_meta_web_aceitos_total counter", `zaturno_ads_meta_web_aceitos_total ${this.web.get("aceitos") ?? 0}`)
        const delay = "zaturno_ads_meta_web_atraso_seconds"
        lines.push(`# TYPE ${delay} histogram`)
        DELAY_LIMITS.forEach((limit, i) => lines.push(`${delay}_bucket{le="${limit}"} ${this.webDelay.buckets[i]}`))
        lines.push(`${delay}_bucket{le="+Inf"} ${this.webDelay.count}`, `${delay}_sum ${this.webDelay.sum}`, `${delay}_count ${this.webDelay.count}`)
        return lines
    }

    private renderMeta(): string[] {
        const lines: string[] = []
        for (const name of ["fatos", "bloqueios", "tentativas", "http"]) {
            const metric = `zaturno_ads_meta_whatsapp_${name}_total`
            lines.push(`# TYPE ${metric} counter`)
            for (const [series, count] of this.meta) if (series.startsWith(`${name}{`)) lines.push(`${metric}${series.slice(name.length)} ${count}`)
        }
        lines.push("# TYPE zaturno_ads_meta_whatsapp_aceitos_total counter", `zaturno_ads_meta_whatsapp_aceitos_total ${this.meta.get("aceitos") ?? 0}`)
        const delay = "zaturno_ads_meta_whatsapp_atraso_seconds"
        lines.push(`# TYPE ${delay} histogram`)
        DELAY_LIMITS.forEach((limit, i) => lines.push(`${delay}_bucket{le="${limit}"} ${this.metaDelay.buckets[i]}`))
        lines.push(`${delay}_bucket{le="+Inf"} ${this.metaDelay.count}`, `${delay}_sum ${this.metaDelay.sum}`, `${delay}_count ${this.metaDelay.count}`)
        return lines
    }

    private readonly stage = new Map<string, number>()
    private readonly stageDelay = { count: 0, sum: 0, buckets: DELAY_LIMITS.map(() => 0) }

    /** `series` = nome e rótulos já montados com categorias fixas. */
    countStage(series: string): void {
        this.stage.set(series, (this.stage.get(series) ?? 0) + 1)
    }

    observeStageDelay(seconds: number): void {
        this.stageDelay.count++
        this.stageDelay.sum += seconds
        DELAY_LIMITS.forEach((limit, i) => {
            if (seconds <= limit) this.stageDelay.buckets[i]++
        })
    }

    private renderStage(): string[] {
        const lines: string[] = []
        for (const name of ["fatos", "recuperacoes", "bloqueios", "tentativas", "http"]) {
            const metric = `zaturno_ads_conversion_leads_${name}_total`
            lines.push(`# TYPE ${metric} counter`)
            for (const [series, count] of this.stage) if (series.startsWith(`${name}{`)) lines.push(`${metric}${series.slice(name.length)} ${count}`)
        }
        lines.push("# TYPE zaturno_ads_conversion_leads_aceitos_total counter", `zaturno_ads_conversion_leads_aceitos_total ${this.stage.get("aceitos") ?? 0}`)
        const delay = "zaturno_ads_conversion_leads_atraso_seconds"
        lines.push(`# TYPE ${delay} histogram`)
        DELAY_LIMITS.forEach((limit, i) => lines.push(`${delay}_bucket{le="${limit}"} ${this.stageDelay.buckets[i]}`))
        lines.push(`${delay}_bucket{le="+Inf"} ${this.stageDelay.count}`, `${delay}_sum ${this.stageDelay.sum}`, `${delay}_count ${this.stageDelay.count}`)
        return lines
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

    private readonly googleCounts = new Map<string, number>()
    private readonly googleDelay = { count: 0, sum: 0, buckets: DELAY_LIMITS.map(() => 0) }

    observeGoogleDelay(seconds: number): void {
        this.googleDelay.count++
        this.googleDelay.sum += seconds
        DELAY_LIMITS.forEach((limit, i) => {
            if (seconds <= limit) this.googleDelay.buckets[i]++
        })
    }

    /** `value` só recebe os valores fixos acima. */
    countGoogle(group: "fatos" | "recuperacoes" | "tentativas" | "processamentos" | "chamadas", value: string): void {
        const key = `${group}:${value}`
        this.googleCounts.set(key, (this.googleCounts.get(key) ?? 0) + 1)
    }

    private renderGoogle(): string[] {
        const count = (key: string) => this.googleCounts.get(key) ?? 0
        return [
            "# TYPE zaturno_ads_google_fatos_total counter",
            ...GOOGLE_FACTS.map((value) => `zaturno_ads_google_fatos_total{resultado="${value}"} ${count(`fatos:${value}`)}`),
            "# TYPE zaturno_ads_google_recuperacoes_total counter",
            `zaturno_ads_google_recuperacoes_total ${count("recuperacoes:processado")}`,
            "# TYPE zaturno_ads_google_processamentos_total counter",
            ...GOOGLE_RESULTS.map((value) => `zaturno_ads_google_processamentos_total{resultado="${value}"} ${count(`processamentos:${value}`)}`),
            "# TYPE zaturno_ads_google_tentativas_total counter",
            ...GOOGLE_RESULTS.map((value) => `zaturno_ads_google_tentativas_total{resultado="${value}"} ${count(`tentativas:${value}`)}`),
            "# TYPE zaturno_ads_google_chamadas_total counter",
            ...GOOGLE_CALLS.flatMap((call) => GOOGLE_CALL_RESULTS.map((result) => `zaturno_ads_google_chamadas_total{tipo="${call}",resultado="${result}"} ${count(`chamadas:${call}:${result}`)}`)),
            "# TYPE zaturno_ads_google_atraso_seconds histogram",
            ...DELAY_LIMITS.map((limit, i) => `zaturno_ads_google_atraso_seconds_bucket{le="${limit}"} ${this.googleDelay.buckets[i]}`),
            `zaturno_ads_google_atraso_seconds_bucket{le="+Inf"} ${this.googleDelay.count}`,
            `zaturno_ads_google_atraso_seconds_sum ${this.googleDelay.sum}`,
            `zaturno_ads_google_atraso_seconds_count ${this.googleDelay.count}`,
        ]
    }

    private readonly formCounts = new Map<string, number>()

    /** `formulario` só recebe os valores fixos acima. */
    countForm(group: "recebidos" | "resultado" | "rejeicao" | "pendencia" | "instalacao", value = ""): void {
        const key = `${group}:${value}`
        this.formCounts.set(key, (this.formCounts.get(key) ?? 0) + 1)
    }

    private renderForms(): string[] {
        const count = (key: string) => this.formCounts.get(key) ?? 0
        return [
            "# TYPE zaturno_ads_formulario_recebidos_total counter",
            `zaturno_ads_formulario_recebidos_total ${count("recebidos:")}`,
            "# TYPE zaturno_ads_formulario_instalacoes_total counter",
            `zaturno_ads_formulario_instalacoes_total ${count("instalacao:")}`,
            "# TYPE zaturno_ads_formulario_resultados_total counter",
            ...FORM_RESULTS.map((value) => `zaturno_ads_formulario_resultados_total{resultado="${value}"} ${count(`resultado:${value}`)}`),
            "# TYPE zaturno_ads_formulario_rejeicoes_total counter",
            ...FORM_REJECTIONS.map((value) => `zaturno_ads_formulario_rejeicoes_total{motivo="${value}"} ${count(`rejeicao:${value}`)}`),
            "# TYPE zaturno_ads_formulario_pendencias_total counter",
            ...FORM_PENDING_REASONS.map((value) => `zaturno_ads_formulario_pendencias_total{motivo="${value}"} ${count(`pendencia:${value}`)}`),
        ]
    }

    private readonly referenceCounts = new Map<string, number>()
    private readonly referenceDelay = { count: 0, sum: 0, buckets: DELAY_LIMITS.map(() => 0) }

    /** `referencia` só recebe os valores fixos acima. */
    countReference(group: "emitida" | "resgatada" | "rejeicao" | "tentativa", value = ""): void {
        const key = `${group}:${value}`
        this.referenceCounts.set(key, (this.referenceCounts.get(key) ?? 0) + 1)
    }

    observeReferenceDelay(seconds: number): void {
        this.referenceDelay.count++
        this.referenceDelay.sum += seconds
        DELAY_LIMITS.forEach((limit, i) => {
            if (seconds <= limit) this.referenceDelay.buckets[i]++
        })
    }

    private renderReferences(): string[] {
        const count = (key: string) => this.referenceCounts.get(key) ?? 0
        const delay = "zaturno_ads_referencia_atraso_seconds"
        return [
            "# TYPE zaturno_ads_referencia_emitidas_total counter",
            `zaturno_ads_referencia_emitidas_total ${count("emitida:")}`,
            "# TYPE zaturno_ads_referencia_resgatadas_total counter",
            `zaturno_ads_referencia_resgatadas_total ${count("resgatada:")}`,
            "# TYPE zaturno_ads_referencia_rejeicoes_total counter",
            ...REFERENCE_REJECTIONS.map((value) => `zaturno_ads_referencia_rejeicoes_total{motivo="${value}"} ${count(`rejeicao:${value}`)}`),
            "# TYPE zaturno_ads_referencia_tentativas_total counter",
            ...REFERENCE_ATTEMPTS.map((value) => `zaturno_ads_referencia_tentativas_total{resultado="${value}"} ${count(`tentativa:${value}`)}`),
            `# TYPE ${delay} histogram`,
            ...DELAY_LIMITS.map((limit, i) => `${delay}_bucket{le="${limit}"} ${this.referenceDelay.buckets[i]}`),
            `${delay}_bucket{le="+Inf"} ${this.referenceDelay.count}`,
            `${delay}_sum ${this.referenceDelay.sum}`,
            `${delay}_count ${this.referenceDelay.count}`,
        ]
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
            ...Array.from(this.marketingPanel,([key,count])=>`zaturno_${key.split(":")[0]}_total{resultado="${key.split(":")[1]}"} ${count}`),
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
        lines.push(...this.renderMeta(), ...this.renderWeb(), ...this.renderStage(), ...this.renderGoogle())
        lines.push(...this.renderForms())
        lines.push(...this.renderReferences())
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

const GOOGLE_OUTCOMES: Record<GoogleResult, Outcome> = { simulado: "success", validado: "success", processado: "success", processado_avisos: "success", bloqueado: "rejected", expirado: "rejected", incerto: "error", falha: "error", aceito: "success", aguardando: "rejected" }

/** ZC-98: primeiro resultado de um marco num destino do Google Ads, uma vez por marco e destino. */
export function observeGoogleFact(result: GoogleFactResult): void {
    measured((metrics) => metrics.countGoogle("fatos", result))
}

/** O Google processou um marco que já tinha sido contado com outro resultado. */
export function observeGoogleRecovery(): void {
    measured((metrics) => metrics.countGoogle("recuperacoes", "processado"))
}

/** Do marco comercial ao processamento confirmado pelo Google. */
export function observeGoogleDelay(happenedAt: Date): void {
    measured((metrics) => metrics.observeGoogleDelay(secondsSince(happenedAt)))
}

/** Cada tentativa, inclusive as que voltam à fila, com a duração da reserva à resposta. */
export function observeGoogleAttempt(result: GoogleResult, seconds: number): void {
    measured((metrics) => {
        metrics.observe("ads_google", GOOGLE_OUTCOMES[result], seconds)
        metrics.countGoogle("tentativas", result)
    })
}

/** Resultado que o Google informou depois do aceite. */
export function observeGoogleProcessing(result: GoogleResult): void {
    measured((metrics) => metrics.countGoogle("processamentos", result))
}

/** Cada chamada HTTP ao Google, à parte dos fatos. */
export function observeGoogleCall(call: GoogleCall, result: GoogleCallResult): void {
    measured((metrics) => metrics.countGoogle("chamadas", `${call}:${result}`))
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

const BLOCK_OF: Record<string, MetaBlock> = {
    sem_comprovacao: "comprovacao",
    outro_canal: "comprovacao",
    mensagem_divergente: "comprovacao",
    contato_nao_identificado: "autorizacao",
    atribuicao_ausente: "autorizacao",
    compartilhamento_ausente: "autorizacao",
    autorizacao_em_conflito: "autorizacao",
    autorizacao_encerrada: "autorizacao",
    autorizacao_expirada: "autorizacao",
    vinculo_inconclusivo: "vinculo",
    conta_divergente: "vinculo",
    numero_divergente: "vinculo",
    anunciante_nao_comprovado: "vinculo",
    anunciante_divergente: "vinculo",
    numero_indisponivel: "vinculo",
    canal_incompativel: "origem",
    origem_incompativel: "origem",
    clique_ausente: "origem",
    interacao_divergente: "origem",
    evidencia_indisponivel: "evidencia",
    ja_transmitido: "duplicidade",
    revisao_transmitida: "duplicidade",
    resultado_incerto: "duplicidade",
}
const metaOutcome = (situacao: string) => META_OUTCOMES.find((item) => item === situacao) ?? null

/** ZC-100: o marco no fim de uma transmissão. "Aguardando" é um estado de passagem e não entra; duração desconhecida é `null`. */
export function observeMetaFact(situacao: string, happenedAt: Date, seconds: number | null): void {
    const outcome = metaOutcome(situacao)
    if (!outcome || outcome === "aguardando") return
    measured((metrics) => {
        metrics.countMeta(`fatos{resultado="${outcome}"}`)
        if (seconds !== null) metrics.observe("ads_meta_whatsapp", outcome === "aceito" ? "success" : outcome === "falha" || outcome === "incerto" ? "error" : "rejected", seconds)
        metrics.observeMetaDelay(secondsSince(happenedAt))
    })
}

/** ZC-100: o primeiro aceite de um resultado, mesmo que a primeira conclusão dele tenha sido outra. */
export function observeMetaAcceptance(): void {
    measured((metrics) => metrics.countMeta("aceitos"))
}

export function observeMetaBlocks(impediments: readonly string[]): void {
    measured((metrics) => {
        for (const block of new Set(impediments.map((item) => BLOCK_OF[item] ?? "configuracao"))) metrics.countMeta(`bloqueios{categoria="${block}"}`)
    })
}

export function observeMetaAttempt(modo: "simulacao" | "validacao_externa" | "transmissao", situacao: string): void {
    const outcome = metaOutcome(situacao) ?? (situacao === "pendente" ? "falha" : situacao === "validado" ? "aceito" : null)
    if (outcome && outcome !== "aguardando") measured((metrics) => metrics.countMeta(`tentativas{modo="${modo}",resultado="${outcome}"}`))
}

export function observeMetaHttp(result: MetaHttp): void {
    measured((metrics) => metrics.countMeta(`http{resultado="${result}"}`))
}

/** ZC-99: o marco no fim de uma transmissão da Meta Ads, uma vez por resultado. */
export function observeMetaWebFact(situacao: string, happenedAt: Date, seconds: number | null): void {
    const outcome = metaOutcome(situacao)
    if (!outcome || outcome === "aguardando") return
    measured((metrics) => {
        metrics.countWeb(`fatos{resultado="${outcome}"}`)
        if (seconds !== null) metrics.observe("ads_meta_web", outcome === "aceito" ? "success" : outcome === "falha" || outcome === "incerto" ? "error" : "rejected", seconds)
        metrics.observeWebDelay(secondsSince(happenedAt))
    })
}

export function observeMetaWebAcceptance(): void {
    measured((metrics) => metrics.countWeb("aceitos"))
}

export function observeMetaWebAttempt(modo: "simulacao" | "validacao_externa" | "transmissao", situacao: string): void {
    const outcome = metaOutcome(situacao) ?? (situacao === "pendente" ? "falha" : situacao === "validado" ? "aceito" : null)
    if (outcome && outcome !== "aguardando") measured((metrics) => metrics.countWeb(`tentativas{modo="${modo}",resultado="${outcome}"}`))
}

export function observeMetaWebHttp(result: MetaHttp): void {
    measured((metrics) => metrics.countWeb(`http{resultado="${result}"}`))
}

export function observeMetaWebFailure(reason: string): void {
    const category = WEB_FAILURES.find((item) => item === reason)
    if (category) measured((metrics) => metrics.countWeb(`falhas{categoria="${category}"}`))
}

/** Disponibilidade da chave comum com o Pixel; não comprova que a Meta deduplicou. */
export function observeMetaWebSharedKey(state: "presente" | "ausente"): void {
    measured((metrics) => metrics.countWeb(`chave_comum{situacao="${state}"}`))
}

const MISSING_SIGNAL: Record<string, string> = { canal_nao_informado: "canal", sinais_da_visita_ausentes: "navegador", pagina_ausente: "pagina", sinais_insuficientes: "correspondencia" }

export function observeMetaWebImpediments(impediments: readonly string[]): void {
    if (impediments.includes("pixel_sem_chave")) observeMetaWebSharedKey("ausente")
    measured((metrics) => {
        for (const item of impediments) if (MISSING_SIGNAL[item]) metrics.countWeb(`sinais_ausentes{categoria="${MISSING_SIGNAL[item]}"}`)
    })
}

/** ZC-94: envio único aceito e gravado. Repetição e teste não contam. */
export function observeFormReceived(): void {
    measured((metrics) => metrics.countForm("recebidos"))
}

/** Primeira comunicação válida do script de um site. */
export function observeFormInstallation(): void {
    measured((metrics) => metrics.countForm("instalacao"))
}

export function observeFormRejection(reason: FormRejection): void {
    measured((metrics) => metrics.countForm("rejeicao", reason))
}

/** Uma vez por resultado comercial gravado. `receivedAt` só no primeiro: a pendência resolvida depois não entra na latência. */
export function observeFormResult(result: FormResult, receivedAt: Date | null, reason?: FormPendingReason): void {
    measured((metrics) => {
        metrics.countForm("resultado", result)
        if (reason) metrics.countForm("pendencia", reason)
        if (receivedAt) metrics.observe("ads_formulario", result === "nova" || result === "reaproveitada" ? "success" : "rejected", secondsSince(receivedAt))
    })
}

/** Cada retomada da rotina, à parte do fato comercial. */
export function observeFormRecovery(outcome: "success" | "error"): void {
    measured((metrics) => metrics.observe("ads_formulario_retomada", outcome, 0))
}

/** ZC-97: referência criada. Repetir a mesma solicitação não conta de novo. */
export function observeReferenceIssued(): void {
    measured((metrics) => metrics.countReference("emitida"))
}

/** Cada execução da associação, inclusive as que falham e se repetem. */
export function observeReferenceAttempt(result: ReferenceAttempt, seconds: number): void {
    measured((metrics) => {
        metrics.countReference("tentativa", result)
        metrics.observe("ads_referencia", result === "falha" ? "error" : result === "sem_vinculo" ? "rejected" : "success", seconds)
    })
}

/** Vínculo confirmado, uma vez por referência; o atraso vai da emissão à chegada da mensagem. */
export function observeReferenceLinked(issuedAt: Date, arrivedAt: Date): void {
    measured((metrics) => {
        metrics.countReference("resgatada")
        metrics.observeReferenceDelay(Math.max(0, (arrivedAt.getTime() - issuedAt.getTime()) / 1000))
    })
}

export function observeReferenceRejection(reason: ReferenceRejection): void {
    measured((metrics) => metrics.countReference("rejeicao", reason))
}

export function observeDashboard(operation:'ads_painel'|'ads_reconciliacao',result:'abertura'|'filtro'|'automatica'|'ferramenta'|'erro'|'completa'|'interrompida'|'parcial'|'recuperacao'|'elegivel'|'recuperada',start:number){measured(metrics=>{
 if(result!=='elegivel'&&result!=='recuperada')metrics.observe(operation,result==='erro'||result==='interrompida'?'error':'success',Math.max(0,Date.now()-start)/1000)
 const key=operation+':'+result
 metrics.marketingPanel.set(key,(metrics.marketingPanel.get(key)??0)+1)
})}
export type StageMark = "elegivel" | "aceito" | "recuperado" | "ausente" | "invalido" | "ambiguo" | "prazo"
export function observeStageMark(mark:StageMark){
    measured(m=>m.countStage(mark==="aceito"?"aceitos":mark==="recuperado"?'recuperacoes{resultado="aceito"}':mark==="elegivel"?'fatos{resultado="elegivel"}':`bloqueios{categoria="${mark}"}`))
}
export function observeStageAttempt(mode:"simulacao"|"validacao_externa"|"transmissao",status:string){
    const result=metaOutcome(status)??"falha"
    measured(m=>m.countStage(`tentativas{modo="${mode}",resultado="${result}"}`))
}
export function observeStageHttp(mode:"teste"|"transmissao"|"verificacao",result:MetaHttp,seconds:number,delay?:number){
    measured(m=>{
        m.countStage(`http{modo="${mode}",resultado="${result}"}`)
        if(mode==="transmissao"){
            m.observe("ads_conversion_leads",result==="aceito"?"success":"error",seconds)
            if(delay!==undefined)m.observeStageDelay(delay)
        }
    })
}
