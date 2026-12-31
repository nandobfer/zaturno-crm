import type { IMarketingConversionDelivery as Delivery } from "@/lib/db/models/MarketingConversionDelivery"
import { MarketingGoogleRequest } from "@/lib/db/models/MarketingGoogleRequest"
import { MarketingConversionAttempt } from "@/lib/db/models/MarketingConversionAttempt"
import { activeConditions, type RetentionPolicy } from "../utils/expiration"
import { ATTEMPT_PATHS } from "../services/policy-service"
import { RETRYABLE_STATUSES, SEND_WARNINGS, SEND_REASONS } from "../google-ads/constants"
import { REPROCESSABLE, SEND_REASON_LABELS } from "../conversions/destinations/meta/constants"
import { IMPEDIMENT_LABELS, type DeliveryStatus } from "../conversions/constants"

export function deliveryNotes(row: Delivery | null, factImpediments: Delivery["impedimentos"]) {
    const impedimentos = new Set([...(row?.impedimentos ?? []), ...(factImpediments ?? [])])
    const motivos = [...impedimentos].map((i) => IMPEDIMENT_LABELS[i])
    if (row?.google?.motivo) motivos.push(SEND_REASONS[row.google.motivo].texto)
    if (row?.motivo) motivos.push(SEND_REASON_LABELS[row.motivo])
    const avisos: string[] = (row?.google?.avisos ?? []).map((code) => SEND_WARNINGS[code])
    if (row?.chavePixel === "divergente") avisos.push("O evento ou conjunto de dados do Pixel diverge do envio.")
    if (row?.chavePixel === "ausente") avisos.push("Sem identificador comum com o Pixel.")
    return { impedimentos, motivos, avisos }
}

export const accepted = (s: DeliveryStatus) => ["aceito", "processando", "processado", "processado_avisos", "atribuido"].includes(s)
export const retryable = (d: Delivery) =>
    !d.aceiteConfirmado &&
    d.modo !== "validacao_externa" &&
    !d.marketing.token &&
    (d.google ? RETRYABLE_STATUSES.some((s) => s === d.situacao) : !!d.conexaoId && REPROCESSABLE.includes(d.situacao))
export const destination = (d: Delivery) => String(d.conexaoId ?? d.google?.mapeamentoId ?? (d.google ? "google" : "local"))
export async function evidence(rows: Delivery[], policy: RetentionPolicy, now: Date) {
    const companyId = rows[0]?.companyId
    const result = new Map<string, ReturnType<typeof milestones>>()
    if (!companyId) return result
    const filter = { companyId, $and: activeConditions(policy, "retencaoEvidencias", ATTEMPT_PATHS, now) }
    const [requests, attempts] = await Promise.all([
        MarketingGoogleRequest.find(
            { ...filter, _id: { $in: rows.flatMap((r) => (r.google?.requestId ? [r.google.requestId] : [])) } },
            "aceitoEm em estado itens",
        ).lean(),
        MarketingConversionAttempt.find({ ...filter, deliveryId: { $in: rows.map((r) => r._id) } }, "deliveryId resultado em")
            .sort({ em: 1 })
            .lean(),
    ])
    const lots = new Map(requests.map((r) => [String(r._id), r]))
    const history = new Map<string, typeof attempts>()
    for (const a of attempts) {
        const key = String(a.deliveryId)
        const items = history.get(key) ?? []
        items.push(a)
        history.set(key, items)
    }
    for (const d of rows) {
        const key = String(d._id),
            lot = lots.get(String(d.google?.requestId))
        const linked = lot?.itens.some((i) => String(i.deliveryId) === key) ? lot : undefined
        result.set(key, milestones(d, history.get(key) ?? [], linked))
    }
    return result
}
export function milestones(d: Delivery, attempts: { resultado: DeliveryStatus; em: Date }[], lot?: { aceitoEm: Date | null; em: Date; estado: string }) {
    const real = d.modo === "transmissao",
        ok = real && !!(d.aceiteConfirmado || lot?.aceitoEm || accepted(d.situacao) || attempts.some((a) => accepted(a.resultado)))
    const sent = real
        ? ((lot?.estado !== "transmitindo" ? lot?.em : null) ?? d.transmitidaEm ?? (ok ? attempts.find((a) => accepted(a.resultado))?.em : null))
        : null
    const final = real && sent && d.concluidaEm && d.concluidaEm >= sent ? d.concluidaEm : null
    return {
        atrasoSegundos: final && sent ? Math.floor((+final - +sent) / 1000) : null,
        elegivel: !!sent || ok || ["simulado", "validado"].includes(d.situacao),
        transmitido: !!sent || ok,
        em: sent?.toISOString() ?? null,
        aceito: ok,
        processado: real && ["processado", "processado_avisos", "atribuido"].includes(d.situacao),
        atribuido: real && d.situacao === "atribuido",
        falhou: !!sent && !ok && d.situacao === "falha",
        tentativas: attempts.map((a) => ({ em: a.em.toISOString(), resultado: a.resultado })),
    }
}
