import type { z } from "zod"
import { debugFetch, integrationDebug } from "@/lib/integrations/debug"
import { loggerFor } from "@/lib/logger"
import { ccSubscriptionSchema, ccSummarySchema, ccWhoamiSchema, failedFields, type CcSubscription, type CcSummary, type CcWhoami } from "./cc-schemas"

/**
 * Cliente da API da CLI do Command Code (`/alpha/*`, SOMENTE servidor; portado do Opex, OPE-190/OPE-203): os mesmos
 * endpoints que o `/usage` da CLI oficial lê, com a chave do chaveiro `ai_command_code`. Usado só pela rotina
 * `ai-subscription-days`. Não documentados: 404 ou formato novo viram erro (a assinatura não é legível), nunca números
 * inventados. O debug registra só método, URL, cabeçalhos mascarados e status; o Zod descarta nome, e-mail e os
 * campos de cobrança.
 */

export const COMMAND_CODE_ALPHA_URL = "https://api.commandcode.ai/alpha"
const COMMAND_CODE_USAGE_USER_AGENT = "CRM Marketing Zaturno (command-code)"
const LABEL = "Command Code (uso)"
const CC_REQUEST_TIMEOUT_MS = 15_000
const CC_FAILED_DAY_CACHE_MS = 90_000
const CC_RECENT_DAY_CACHE_MS = 10 * 60_000
const CC_CLOSED_DAY_CACHE_MS = 6 * 60 * 60_000
const CC_SERIES_CONCURRENCY = 5
const DAY_MS = 86_400_000

const log = () => loggerFor({ module: "ai-billing", source: "command-code" })
const utcDateKey = (ms: number) => new Date(ms).toISOString().slice(0, 10)
const dayStartMs = (key: string) => Date.parse(`${key}T00:00:00Z`)

export class CommandCodeAlphaError extends Error {
    constructor(
        message: string,
        readonly status: number | null,
        /** O endpoint sumiu ou mudou de formato: a assinatura não é legível pela API da CLI. */
        readonly unavailable: boolean,
    ) {
        super(message)
        this.name = "CommandCodeAlphaError"
    }
}

/** Mensagem pt-BR para uma resposta de erro da API da CLI (`unavailable` = endpoint que sumiu). */
export function ccAlphaStatusMessage(status: number): { message: string; unavailable: boolean } {
    if (status === 401) return { message: "O Command Code recusou a chave na API da CLI (HTTP 401). Confira a chave em Integrações › Inteligência artificial › Command Code.", unavailable: false }
    if (status === 403) return { message: "A chave não tem acesso aos dados de uso do Command Code (HTTP 403).", unavailable: false }
    if (status === 404) return { message: "A API da CLI do Command Code (/alpha) não respondeu este endpoint (HTTP 404): a assinatura não é legível por ela no momento.", unavailable: true }
    if (status === 429) return { message: "O Command Code limitou as consultas de uso (HTTP 429). Tente novamente em alguns minutos.", unavailable: false }
    return { message: `A API da CLI do Command Code respondeu HTTP ${status}.`, unavailable: false }
}

/** Formato não reconhecido: cita só os campos, nunca valores. */
export function ccFormatMessage(endpoint: string, fields: readonly string[]): string {
    return `A API da CLI do Command Code respondeu num formato não reconhecido em ${endpoint}${fields.length ? ` (campos: ${fields.join(", ")})` : ""}: a assinatura não é legível por ela no momento.`
}

async function alphaGet<T>(apiKey: string, path: string, schema: z.ZodType<T>, signal?: AbortSignal): Promise<T> {
    const timeout = AbortSignal.timeout(CC_REQUEST_TIMEOUT_MS)
    let res: Response
    try {
        res = await debugFetch(integrationDebug("ai_command_code"), LABEL, `${COMMAND_CODE_ALPHA_URL}${path}`, {
            headers: { Authorization: `Bearer ${apiKey}`, Accept: "application/json", "User-Agent": COMMAND_CODE_USAGE_USER_AGENT },
            cache: "no-store",
            signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
        })
    } catch (error) {
        if (signal?.aborted) throw error
        throw new CommandCodeAlphaError(`Não foi possível conectar à API de uso do Command Code: ${error instanceof Error ? error.message : String(error)}`, null, false)
    }
    const endpoint = path.split("?")[0]!
    if (!res.ok) {
        await res.body?.cancel().catch(() => undefined)
        const { message, unavailable } = ccAlphaStatusMessage(res.status)
        throw new CommandCodeAlphaError(message, res.status, unavailable)
    }
    let body: unknown
    try {
        body = await res.json()
    } catch {
        throw new CommandCodeAlphaError(ccFormatMessage(endpoint, []), res.status, true)
    }
    const parsed = schema.safeParse(body)
    if (!parsed.success) throw new CommandCodeAlphaError(ccFormatMessage(endpoint, failedFields(parsed.error)), res.status, true)
    return parsed.data
}

const withOrg = (path: string, orgId: string | null, extra: Record<string, string> = {}) => {
    const params = new URLSearchParams({ ...(orgId ? { orgId } : {}), ...extra })
    const query = params.toString()
    return query ? `${path}?${query}` : path
}

export function fetchCcWhoami(apiKey: string, signal?: AbortSignal): Promise<CcWhoami> {
    return alphaGet(apiKey, "/whoami", ccWhoamiSchema, signal)
}

export function fetchCcSubscription(apiKey: string, orgId: string | null, signal?: AbortSignal): Promise<CcSubscription> {
    return alphaGet(apiKey, withOrg("/billing/subscriptions", orgId), ccSubscriptionSchema, signal)
}

/** Totais desde `sinceMs` até agora (`since` em ISO). */
export function fetchCcSummary(apiKey: string, orgId: string | null, sinceMs: number, signal?: AbortSignal): Promise<CcSummary> {
    return alphaGet(apiKey, withOrg("/usage/summary", orgId, { since: new Date(sinceMs).toISOString() }), ccSummarySchema, signal)
}

/** Identidade da conta para não somar duas vezes as chaves da mesma conta: a organização ou, sem ela, o usuário. */
export function ccAccountKey(whoami: CcWhoami): string | null {
    if (whoami.org?.id) return `org:${whoami.org.id}`
    if (whoami.user?.id) return `user:${whoami.user.id}`
    return null
}

/**
 * Limites da série do ciclo: o início do ciclo e o início de cada dia UTC seguinte até hoje (inclusive). Cada
 * limite vira um `summary?since=`; o dia `i` é a diferença entre o limite dele e o do dia seguinte.
 */
export function ccSeriesBoundaries(cycleStartMs: number, nowMs: number): { date: string; sinceMs: number }[] {
    if (nowMs <= cycleStartMs) return []
    const boundaries = [{ date: utcDateKey(cycleStartMs), sinceMs: cycleStartMs }]
    for (let start = dayStartMs(utcDateKey(cycleStartMs)) + DAY_MS; start <= nowMs; start += DAY_MS) boundaries.push({ date: utcDateKey(start), sinceMs: start })
    return boundaries
}

export interface CcDayCredits {
    /** Créditos do pool mensal usados no dia (no primeiro dia, só a parte do ciclo); `null` sem dados. */
    credits: number | null
    /** Diferença negativa entre duas leituras (consumo no meio): contou 0. */
    partial: boolean
}

/**
 * Créditos de cada dia pelos totais acumulados desde cada limite (`totals[i]` = `since(limite i)`): dia `i` =
 * `totals[i] − totals[i+1]`; o último (hoje) = `totals[n−1]`. Falta de um dos dois → sem dados.
 */
export function ccDailyCredits(boundaries: readonly { date: string }[], totals: readonly (number | null)[]): Map<string, CcDayCredits> {
    const days = new Map<string, CcDayCredits>()
    boundaries.forEach((boundary, index) => {
        const current = totals[index] ?? null
        const next = index + 1 < boundaries.length ? (totals[index + 1] ?? null) : 0
        if (current === null || next === null) {
            days.set(boundary.date, { credits: null, partial: false })
            return
        }
        const diff = current - next
        days.set(boundary.date, diff < 0 ? { credits: 0, partial: true } : { credits: diff, partial: false })
    })
    return days
}

interface DayEntry {
    at: number
    ttl: number
    value: CcDayCredits
}

const globalStore = globalThis as typeof globalThis & { __commandCodeBillingSeries?: Map<string, DayEntry> }
const store = () => (globalStore.__commandCodeBillingSeries ??= new Map())

/** Somente testes: zera a memória da série. */
export function resetCcSeriesCacheForTests(): void {
    globalStore.__commandCodeBillingSeries = undefined
}

async function mapLimit<T, R>(items: readonly T[], limit: number, run: (item: T) => Promise<R>): Promise<R[]> {
    const results = new Array<R>(items.length)
    let next = 0
    const worker = async () => {
        while (next < items.length) {
            const index = next++
            results[index] = await run(items[index]!)
        }
    }
    await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker))
    return results
}

/**
 * Créditos do pool mensal por dia do ciclo que começa em `cycleStartMs`. `forceToday` relê o dia de hoje. Só os
 * limites dos dias que faltam na memória (fechados 6 h, hoje 10 min, falhas 90 s) são consultados.
 */
export async function loadCcDays(options: { apiKey: string; keyId: string; orgId: string | null; cycleStartMs: number; nowMs: number; forceToday: boolean }): Promise<Map<string, CcDayCredits>> {
    const { apiKey, keyId, orgId, cycleStartMs, nowMs, forceToday } = options
    const boundaries = ccSeriesBoundaries(cycleStartMs, nowMs)
    const today = utcDateKey(nowMs)
    const cache = store()
    const cacheKey = (date: string) => `${keyId}:${cycleStartMs}:${date}`
    const result = new Map<string, CcDayCredits>()
    const missing: number[] = []
    boundaries.forEach((boundary, index) => {
        const hit = cache.get(cacheKey(boundary.date))
        const fresh = hit && nowMs - hit.at < hit.ttl && !(forceToday && boundary.date === today)
        if (fresh) result.set(boundary.date, hit.value)
        else missing.push(index)
    })
    if (!missing.length) return result

    // Cada dia precisa do limite dele e do seguinte (o último, hoje, só do dele).
    const needed = [...new Set(missing.flatMap((index) => (index + 1 < boundaries.length ? [index, index + 1] : [index])))].sort((a, b) => a - b)
    const totals = new Array<number | null>(boundaries.length).fill(null)
    await mapLimit(needed, CC_SERIES_CONCURRENCY, async (index) => {
        try {
            const summary = await fetchCcSummary(apiKey, orgId, boundaries[index]!.sinceMs)
            totals[index] = summary.totalMonthlyCredits ?? null
        } catch (error) {
            log().warn({ date: boundaries[index]!.date, err: error instanceof Error ? error.message : String(error) }, "[ai-billing] limite da série do Command Code indisponível")
        }
    })
    const computed = ccDailyCredits(boundaries, totals)
    for (const index of missing) {
        const date = boundaries[index]!.date
        const value = computed.get(date) ?? { credits: null, partial: false }
        const ttl = value.credits === null ? CC_FAILED_DAY_CACHE_MS : date === today ? CC_RECENT_DAY_CACHE_MS : CC_CLOSED_DAY_CACHE_MS
        cache.set(cacheKey(date), { at: nowMs, ttl, value })
        result.set(date, value)
    }
    return result
}
