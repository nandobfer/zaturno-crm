import { MarketingGoogleQuota } from "@/lib/db/models/MarketingGoogleQuota"
import { GOOGLE_LIMITS, type SendReason } from "../constants"

export type QuotaOperation = "envio" | "consulta"

const MINUTE = 60_000
const PACIFIC = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" })

/** Dia da cota e quanto falta para renovar: ela vira à meia-noite do horário do Pacífico. */
export function quotaDay(now: Date): { dia: string; renovaEm: Date } {
    const part = Object.fromEntries(PACIFIC.formatToParts(now).map(({ type, value }) => [type, value]))
    const elapsed = (Number(part.hour) * 3600 + Number(part.minute) * 60 + Number(part.second)) * 1000
    return { dia: `${part.year}-${part.month}-${part.day}`, renovaEm: new Date(now.getTime() + 24 * 60 * MINUTE - elapsed) }
}

/** Passo aleatório: as empresas não voltam todas no mesmo instante. */
export const jitter = (ms: number) => Math.round(ms * (0.8 + Math.random() * 0.4))

export type QuotaAnswer = { ok: true } | { ok: false; motivo: Extract<SendReason, "limite_minuto" | "limite_diario">; ate: Date }

const count = async (id: string, expiraEm: Date) => ((await MarketingGoogleQuota.findOneAndUpdate({ _id: id }, { $inc: { total: 1 }, $setOnInsert: { expiraEm } }, { upsert: true, returnDocument: "after" }).lean()) as { total: number }).total

/** Reserva uma chamada na cota do aplicativo, somada entre todas as empresas e processos. */
export async function takeQuota(operation: QuotaOperation, now: Date): Promise<QuotaAnswer> {
    const next = new Date((Math.floor(now.getTime() / MINUTE) + 1) * MINUTE)
    if ((await count(`${operation}:minuto:${now.toISOString().slice(0, 16)}`, new Date(next.getTime() + MINUTE))) > GOOGLE_LIMITS.porMinuto) return { ok: false, motivo: "limite_minuto", ate: new Date(next.getTime() + jitter(10_000)) }
    const { dia, renovaEm } = quotaDay(now)
    if ((await count(`${operation}:dia:${dia}`, new Date(renovaEm.getTime() + 24 * 60 * MINUTE))) > GOOGLE_LIMITS.porDia) return { ok: false, motivo: "limite_diario", ate: new Date(renovaEm.getTime() + jitter(MINUTE)) }
    return { ok: true }
}
