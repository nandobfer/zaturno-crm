import type { ConsentState, StoredConsentState } from "../constants"
import { effectiveExpiry, isExpired, type RetentionPolicy } from "./expiration"

/** Partes da manifestação que decidem a elegibilidade. */
export interface ConsentRecord {
    _id: unknown
    estado: StoredConsentState
    manifestadaEm: Date
    registradaEm: Date
    validaAte: Date | null
    politicaVersao: number
    /** Veio de outro cadastro de contato na mescla: fica no histórico, sem valer para o contato que recebeu. */
    herdada?: boolean
    /** Autorização de um envio de formulário (ZC-94): não decide a situação geral do contato. */
    submissaoId?: unknown
    /** Autorização trazida por uma referência do WhatsApp (ZC-97): vale só para aquela origem. */
    referenciaId?: unknown
    encerramento?: { por: string | null } | null
    /** Conflito de manifestações na mescla: bloqueada até uma manifestação nova. */
    conflitoEm?: Date | null
}

export interface CurrentConsent<T extends ConsentRecord> {
    estado: ConsentState
    registro: T | null
    validaAte: Date | null
    conflito: boolean
}

/** Envio ou referência a que a autorização está presa; `null` = é a situação geral do contato. */
export const consentScope = (record: Pick<ConsentRecord, "submissaoId" | "referenciaId">): string | null => {
    const id = record.submissaoId ?? record.referenciaId
    return id ? String(id) : null
}

export function compareConsents(a: ConsentRecord, b: ConsentRecord): number {
    return a.manifestadaEm.getTime() - b.manifestadaEm.getTime() || a.registradaEm.getTime() - b.registradaEm.getTime() || String(a._id).localeCompare(String(b._id))
}

/** Situação atual de uma finalidade: vale a manifestação mais recente do próprio contato. */
export function currentConsent<T extends ConsentRecord>(records: readonly T[], policy: RetentionPolicy, now: Date): CurrentConsent<T> {
    const latest = [...records].filter((record) => !consentScope(record) && !(record.herdada && record.estado === "autorizada")).sort(compareConsents).at(-1) ?? null
    if (!latest) return { estado: "desconhecida", registro: null, validaAte: null, conflito: false }
    if (latest.estado !== "autorizada" || !latest.validaAte) return { estado: latest.estado === "autorizada" ? "desconhecida" : latest.estado, registro: latest, validaAte: null, conflito: false }
    const record = { marco: latest.manifestadaEm, venceEm: latest.validaAte, versao: latest.politicaVersao }
    if (isExpired(policy, "validadeAutorizacao", record, now)) return { estado: "expirada", registro: latest, validaAte: null, conflito: false }
    if (latest.conflitoEm) return { estado: "desconhecida", registro: latest, validaAte: null, conflito: true }
    return { estado: "autorizada", registro: latest, validaAte: effectiveExpiry(policy, "validadeAutorizacao", record), conflito: false }
}

/**
 * O contato recusou ou revogou diretamente à empresa? Então a manifestação feita no site não vale. A revogação
 * feita no próprio site (sem autor) não impede uma autorização nova lá. Espera os registros de uma finalidade só.
 */
export function isWebBlocked(records: readonly ConsentRecord[]): boolean {
    const latest = records
        .filter((record) => !consentScope(record) || record.conflitoEm || (record.estado === "revogada" && Boolean(record.encerramento?.por)))
        .sort(compareConsents)
        .at(-1)
    return Boolean(latest && (latest.estado === "recusada" || latest.estado === "revogada" || latest.conflitoEm))
}

/** Autorização dada nos envios de formulário ou nas referências do próprio lead (ZC-94/97): vale só para ele. */
function submissionCovering<T extends ConsentRecord>(records: readonly T[], policy: RetentionPolicy, occurredAt: Date, now: Date, submissions: ReadonlySet<string>): T | null {
    if (submissions.size === 0 || isWebBlocked(records)) return null
    const covering = records.filter(
        (record) =>
            record.estado === "autorizada" &&
            submissions.has(consentScope(record) ?? "") &&
            record.validaAte &&
            record.manifestadaEm.getTime() <= occurredAt.getTime() &&
            !isExpired(policy, "validadeAutorizacao", { marco: record.manifestadaEm, venceEm: record.validaAte, versao: record.politicaVersao }, now),
    )
    return [...covering].sort(compareConsents).at(-1) ?? null
}

/** Só a autorização dada no próprio envio: a de outro formulário, ou a geral do contato, não libera os sinais dele (ZC-99). */
export const consentOfSubmission = <T extends ConsentRecord>(records: readonly T[], policy: RetentionPolicy, occurredAt: Date, now: Date, submission: string): T | null => submissionCovering(records, policy, occurredAt, now, new Set([submission]))

const NO_SUBMISSIONS: ReadonlySet<string> = new Set()

/** Autorização que cobre uma interação: válida agora e já manifestada quando a interação aconteceu (nunca retroativa). */
export function consentCovering<T extends ConsentRecord>(records: readonly T[], policy: RetentionPolicy, occurredAt: Date, now: Date, submissions = NO_SUBMISSIONS): T | null {
    if (currentConsent(records, policy, now).estado !== "autorizada") return submissionCovering(records, policy, occurredAt, now, submissions)
    // Com a autorização renovada, a interação anterior à renovação ainda é coberta pela que valia quando ela aconteceu.
    const covering = records.filter(
        (record) =>
            record.estado === "autorizada" &&
            !consentScope(record) &&
            !record.herdada &&
            !record.conflitoEm &&
            record.validaAte &&
            record.manifestadaEm.getTime() <= occurredAt.getTime() &&
            !isExpired(policy, "validadeAutorizacao", { marco: record.manifestadaEm, venceEm: record.validaAte, versao: record.politicaVersao }, now),
    )
    return [...covering].sort(compareConsents).at(-1) ?? submissionCovering(records, policy, occurredAt, now, submissions)
}
