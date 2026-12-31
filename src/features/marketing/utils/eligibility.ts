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
    /** Conflito de manifestações na mescla: bloqueada até uma manifestação nova. */
    conflitoEm?: Date | null
}

export interface CurrentConsent<T extends ConsentRecord> {
    estado: ConsentState
    registro: T | null
    validaAte: Date | null
    conflito: boolean
}

export function compareConsents(a: ConsentRecord, b: ConsentRecord): number {
    return a.manifestadaEm.getTime() - b.manifestadaEm.getTime() || a.registradaEm.getTime() - b.registradaEm.getTime() || String(a._id).localeCompare(String(b._id))
}

/** Situação atual de uma finalidade: vale a manifestação mais recente do próprio contato. */
export function currentConsent<T extends ConsentRecord>(records: readonly T[], policy: RetentionPolicy, now: Date): CurrentConsent<T> {
    const latest = [...records].filter((record) => !(record.herdada && record.estado === "autorizada")).sort(compareConsents).at(-1) ?? null
    if (!latest) return { estado: "desconhecida", registro: null, validaAte: null, conflito: false }
    if (latest.estado !== "autorizada" || !latest.validaAte) return { estado: latest.estado === "autorizada" ? "desconhecida" : latest.estado, registro: latest, validaAte: null, conflito: false }
    const record = { marco: latest.manifestadaEm, venceEm: latest.validaAte, versao: latest.politicaVersao }
    if (isExpired(policy, "validadeAutorizacao", record, now)) return { estado: "expirada", registro: latest, validaAte: null, conflito: false }
    if (latest.conflitoEm) return { estado: "desconhecida", registro: latest, validaAte: null, conflito: true }
    return { estado: "autorizada", registro: latest, validaAte: effectiveExpiry(policy, "validadeAutorizacao", record), conflito: false }
}

/** Autorização que cobre uma interação: válida agora e já manifestada quando a interação aconteceu (nunca retroativa). */
export function consentCovering<T extends ConsentRecord>(records: readonly T[], policy: RetentionPolicy, occurredAt: Date, now: Date): T | null {
    if (currentConsent(records, policy, now).estado !== "autorizada") return null
    // Com a autorização renovada, a interação anterior à renovação ainda é coberta pela que valia quando ela aconteceu.
    const covering = records.filter(
        (record) =>
            record.estado === "autorizada" &&
            !record.herdada &&
            !record.conflitoEm &&
            record.validaAte &&
            record.manifestadaEm.getTime() <= occurredAt.getTime() &&
            !isExpired(policy, "validadeAutorizacao", { marco: record.manifestadaEm, venceEm: record.validaAte, versao: record.politicaVersao }, now),
    )
    return [...covering].sort(compareConsents).at(-1) ?? null
}
