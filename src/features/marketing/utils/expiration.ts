import { DEFAULT_RETENTION_TERMS, RETENTION_FIELDS, type RetentionField, type RetentionTerms } from "../constants"

/**
 * Vencimentos dos dados de Marketing (ZC-93, D4.1) — ponto ÚNICO do cálculo. Cada registro guarda o marco, o vencimento
 * constituído e a versão da política em que nasceu. A ampliação não muda o que já foi constituído; a redução vale também
 * para os registros anteriores a ela, sempre contada do marco original. Como as reduções saem do histórico de revisões,
 * uma ampliação posterior nunca desfaz uma redução, mesmo com a limpeza ainda pendente.
 */
export const DAY_MS = 86_400_000

export interface PolicyRevision {
    versao: number
    prazos: RetentionTerms
    em: Date
}

export interface RetentionPolicy {
    /** 0 = valores de fábrica, nunca alterados. */
    versao: number
    prazos: RetentionTerms
    /** Todas as alterações, da mais antiga à mais nova. */
    revisoes: PolicyRevision[]
}

export const FACTORY_POLICY: RetentionPolicy = { versao: 0, prazos: { ...DEFAULT_RETENTION_TERMS }, revisoes: [] }

export interface ExpiringRecord {
    marco: Date
    venceEm: Date
    versao: number
}

export interface TermReduction {
    versao: number
    dias: number
}

export const addDays = (date: Date, days: number) => new Date(date.getTime() + days * DAY_MS)

export function reducedFields(from: RetentionTerms, to: RetentionTerms): RetentionField[] {
    return RETENTION_FIELDS.filter((field) => to[field] < from[field])
}

export function changedFields(from: RetentionTerms, to: RetentionTerms): RetentionField[] {
    return RETENTION_FIELDS.filter((field) => to[field] !== from[field])
}

/** Reduções já confirmadas de um prazo. */
export function reductionsOf(policy: RetentionPolicy, field: RetentionField): TermReduction[] {
    let previous: RetentionTerms = DEFAULT_RETENTION_TERMS
    const reductions: TermReduction[] = []
    for (const revision of policy.revisoes) {
        if (revision.prazos[field] < previous[field]) reductions.push({ versao: revision.versao, dias: revision.prazos[field] })
        previous = revision.prazos
    }
    return reductions
}

/** Prazos em vigor numa data (o comprovante segue a política do encerramento, mesmo processado depois). */
export function termsAt(policy: RetentionPolicy, at: Date): { versao: number; prazos: RetentionTerms } {
    let current: { versao: number; prazos: RetentionTerms } = { versao: 0, prazos: DEFAULT_RETENTION_TERMS }
    for (const revision of policy.revisoes) if (revision.em.getTime() <= at.getTime()) current = revision
    return { versao: current.versao, prazos: current.prazos }
}

/** Vencimento de um registro novo pela política vigente. */
export function newExpiry(policy: RetentionPolicy, field: RetentionField, marco: Date): ExpiringRecord {
    return { marco, venceEm: addDays(marco, policy.prazos[field]), versao: policy.versao }
}

/** O menor entre o vencimento constituído e o de cada redução posterior ao registro. */
export function effectiveExpiry(policy: RetentionPolicy, field: RetentionField, record: ExpiringRecord): Date {
    const times = reductionsOf(policy, field)
        .filter((reduction) => reduction.versao > record.versao)
        .map((reduction) => addDays(record.marco, reduction.dias).getTime())
    return new Date(Math.min(record.venceEm.getTime(), ...times))
}

/** Vencido assim que atinge o prazo. */
export function isExpired(policy: RetentionPolicy, field: RetentionField, record: ExpiringRecord, now: Date): boolean {
    return effectiveExpiry(policy, field, record).getTime() <= now.getTime()
}

/** Caminhos do marco, do vencimento e da versão no documento. */
export interface ExpiryPaths {
    marco: string
    venceEm: string
    versao: string
}

/** Condições de Mongo equivalentes a `!isExpired` (uma lista para `$and`). */
export function activeConditions(policy: RetentionPolicy, field: RetentionField, paths: ExpiryPaths, now: Date): Record<string, unknown>[] {
    const conditions: Record<string, unknown>[] = [{ [paths.venceEm]: { $gt: now } }]
    for (const reduction of reductionsOf(policy, field)) {
        conditions.push({ $or: [{ [paths.versao]: { $gte: reduction.versao } }, { [paths.marco]: { $gt: addDays(now, -reduction.dias) } }] })
    }
    return conditions
}

/** Condição de Mongo equivalente a `isExpired`. */
export function expiredCondition(policy: RetentionPolicy, field: RetentionField, paths: ExpiryPaths, now: Date): Record<string, unknown> {
    return {
        $or: [
            { [paths.venceEm]: { $lte: now } },
            ...reductionsOf(policy, field).map((reduction) => ({ [paths.versao]: { $lt: reduction.versao }, [paths.marco]: { $lte: addDays(now, -reduction.dias) } })),
        ],
    }
}

/** Para quem guarda só o marco: em cada período da política, o prazo de quem nasceu nele, já com as reduções posteriores. */
function datePeriods(policy: RetentionPolicy, field: RetentionField): Array<{ dias: number; de: Date | null; ate: Date | null }> {
    const reductions = reductionsOf(policy, field)
    const periods = [{ versao: 0, prazos: DEFAULT_RETENTION_TERMS, em: null }, ...policy.revisoes]
    return periods.map(({ versao, prazos, em }, index) => ({
        dias: Math.min(prazos[field], ...reductions.filter((reduction) => reduction.versao > versao).map((reduction) => reduction.dias)),
        de: em,
        ate: periods[index + 1]?.em ?? null,
    }))
}

const inPeriod = ({ de, ate }: { de: Date | null; ate: Date | null }) => ({ $type: "date", ...(de ? { $gte: de } : {}), ...(ate ? { $lt: ate } : {}) })

export function isExpiredByDate(policy: RetentionPolicy, field: RetentionField, marco: Date, now: Date): boolean {
    return datePeriods(policy, field).some(({ dias, de, ate }) => (!de || marco >= de) && (!ate || marco < ate) && marco <= addDays(now, -dias))
}

/** Condição de Mongo equivalente a `isExpiredByDate`. */
export function expiredByDate(policy: RetentionPolicy, field: RetentionField, path: string, now: Date): Record<string, unknown> {
    return { $or: datePeriods(policy, field).map((period) => ({ [path]: { ...inPeriod(period), $lte: addDays(now, -period.dias) } })) }
}

/** Marcos ainda válidos que uma redução para `dias` encurta. Só para redução: o período atual sempre tem prazo maior. */
export function shortenedByDate(policy: RetentionPolicy, field: RetentionField, path: string, dias: number, now: Date): Record<string, unknown> {
    const longer = datePeriods(policy, field).filter((period) => period.dias > dias)
    return { $or: longer.map((period) => ({ [path]: { ...inPeriod(period), $gt: addDays(now, -period.dias) } })) }
}
