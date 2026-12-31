import { MarketingConversionDelivery as Deliveries, type IMarketingConversionDelivery as Delivery } from "@/lib/db/models/MarketingConversionDelivery"
import type { CompanyContext } from "@/lib/auth/context"
import { visiblePipeline } from "../../../google-ads/services/delivery-visibility"
import { assertMarketing } from "../../../services/access"
import { findVisibleConversion } from "../../services/conversion-query"
import { IMPEDIMENT_LABELS, DELIVERY_STATUS_LABELS, type Impediment } from "../../constants"
import { findConnection } from "./connection-service"
import { loadStage } from "./delivery-case"
import { guidanceFor } from "./guidance"
import { freshContext } from "./delivery-service"

export function summarize(rows: Delivery[]) {
    const unique = new Map<string, Delivery>()
    for (const row of rows) {
        if (row.modo !== "transmissao") continue
        const key = String(row.conversionId)
        const previous = unique.get(key)
        if (!previous || row.situacao === "aceito" || (previous.situacao !== "aceito" && row.situacao === "incerto")) unique.set(key, row)
    }
    const values = [...unique.values()]
    const counts = new Map<Impediment, number>()
    for (const row of values) for (const code of row.impedimentos) counts.set(code, (counts.get(code) ?? 0) + 1)
    return {
        elegiveis: values.filter((r) => r.formularioMeta?.elegivelEm).length,
        enviados: values.filter((r) => r.transmitidaEm).length,
        ultima:
            values
                .map((r) => r.transmitidaEm?.toISOString() ?? "")
                .sort()
                .at(-1) || null,
        situacoes: Object.entries(DELIVERY_STATUS_LABELS)
            .map(([code, label]) => ({ label, total: values.filter((r) => r.situacao === code).length }))
            .filter((s) => s.total),
        impedimentos: [...counts].map(([code, total]) => ({ label: IMPEDIMENT_LABELS[code], orientacao: guidanceFor(code), total })),
    }
}
export async function getDiagnostics(ctx: CompanyContext, id: string) {
    assertMarketing(ctx, "marketing.view")
    const doc = await findConnection(ctx.companyId, id)
    if (!ctx.can("funnel.view")) return null
    const pipeline = await visiblePipeline(ctx, { conexaoId: doc._id, modo: "transmissao", situacao: { $nin: ["substituido", "cancelado"] } }, false, "formularios")
    return summarize(
        await Deliveries.aggregate<Delivery>([
            ...pipeline,
            { $match: { "conversao.consolidadaEm": null } },
            { $project: { conversionId: 1, modo: 1, situacao: 1, impedimentos: 1, transmitidaEm: 1, "formularioMeta.elegivelEm": 1 } },
        ]),
    )
}
export async function simulateMetaDelivery(ctx: CompanyContext, lead: string, id: string, conexaoId: string) {
    const { conversion } = await findVisibleConversion(ctx, lead, id, new Date())
    const row = await Deliveries.findOne({
        companyId: ctx.companyId,
        conversionId: conversion._id,
        revisao: conversion.revisao,
        conexaoId,
        formularioMeta: { $exists: true },
    }).lean<Delivery>()
    const item = row ? await loadStage(row, await freshContext(row)) : null
    if (!item) return "Sem estágio para este fato na vigência da conexão."
    const { avaliacao } = item.snapshot
    return avaliacao.prazo.expirado
        ? IMPEDIMENT_LABELS.prazo_vencido
        : avaliacao.elegivel
          ? "Estágio elegível. Nenhum dado foi enviado."
          : avaliacao.impedimentos.map((i) => IMPEDIMENT_LABELS[i]).join(" ")
}
