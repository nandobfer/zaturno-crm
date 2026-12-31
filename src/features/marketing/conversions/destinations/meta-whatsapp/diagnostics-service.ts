import { Types } from "mongoose"
import { Lead } from "@/lib/db/models/Lead"
import { MarketingConversion } from "@/lib/db/models/MarketingConversion"
import { MarketingConversionDelivery, type IMarketingConversionDelivery } from "@/lib/db/models/MarketingConversionDelivery"
import type { CompanyContext } from "@/lib/auth/context"
import { leadScopeFilter } from "@/features/funnel/services/lead-access"
import { assertMarketing } from "../../../services/access"
import { CONVERSION_PATHS, getRetentionPolicy } from "../../../services/policy-service"
import { activeConditions } from "../../../utils/expiration"
import type { DeliveryStatus, Impediment } from "../../constants"
import { findConnection } from "./connection-service"
import { guided } from "./guidance"
import type { MetaDiagnosticsDto } from "./types"

/** Diagnóstico operacional de um vínculo (ZC-100): só conta o que a pessoa alcança no funil. */

const DAYS = 30
const DAY_MS = 86_400_000
type Counted = Pick<IMarketingConversionDelivery, "conversionId" | "situacao" | "impedimentos" | "transmitidaEm">
type Bucket = Exclude<keyof NonNullable<MetaDiagnosticsDto["marcos"]>, "total">

const BUCKET: Partial<Record<DeliveryStatus, Bucket>> = {
    pendente: "pendentes",
    aguardando: "aguardando",
    simulado: "simulados",
    aceito: "aceitos",
    bloqueado: "bloqueados",
    expirado: "expirados",
    falha: "falhas",
    incerto: "incertos",
}

/** Fora do prazo da jornada, o resultado some daqui mesmo antes da limpeza. */
async function reachable(ctx: CompanyContext, rows: readonly Counted[], now: Date): Promise<Counted[]> {
    if (rows.length === 0) return []
    const companyId = new Types.ObjectId(ctx.companyId)
    const conversions = (await MarketingConversion.find({ companyId, _id: { $in: rows.map((row) => row.conversionId) }, $and: activeConditions(await getRetentionPolicy(), "retencaoJornada", CONVERSION_PATHS, now) }, "leadId").lean()) as unknown as Array<{ _id: Types.ObjectId; leadId: Types.ObjectId }>
    const leads = new Set((await Lead.distinct("_id", { $and: [await leadScopeFilter(ctx), { companyId, _id: { $in: conversions.map((item) => item.leadId) } }] })).map(String))
    const visible = new Set(conversions.filter((item) => leads.has(String(item.leadId))).map((item) => String(item._id)))
    return rows.filter((row) => visible.has(String(row.conversionId)))
}

export async function getDiagnostics(ctx: CompanyContext, id: string, now = new Date()): Promise<MetaDiagnosticsDto> {
    assertMarketing(ctx, "marketing.view")
    const connection = await findConnection(ctx.companyId, id)
    const base = { conexaoId: String(connection._id), dias: DAYS }
    if (!ctx.can("funnel.view")) return { ...base, marcos: null, impedimentos: [], ultimaTransmissaoEm: null }
    const found = (await MarketingConversionDelivery.find(
        { companyId: connection.companyId, conexaoId: connection._id, situacao: { $in: Object.keys(BUCKET) }, criadaEm: { $gte: new Date(now.getTime() - DAYS * DAY_MS) } },
        "conversionId situacao impedimentos transmitidaEm",
    ).lean()) as unknown as Counted[]
    const rows = await reachable(ctx, found, now)
    const marcos = { total: rows.length, simulados: 0, aceitos: 0, aguardando: 0, pendentes: 0, bloqueados: 0, expirados: 0, falhas: 0, incertos: 0 }
    const counts = new Map<Impediment, number>()
    for (const row of rows) {
        const bucket = BUCKET[row.situacao]
        if (bucket) marcos[bucket] += 1
        for (const code of row.impedimentos) counts.set(code, (counts.get(code) ?? 0) + 1)
    }
    const last = rows.reduce<Date | null>((latest, row) => (row.transmitidaEm && (!latest || row.transmitidaEm > latest) ? row.transmitidaEm : latest), null)
    const impedimentos = [...counts].sort((a, b) => b[1] - a[1]).map(([code, quantidade]) => ({ ...guided([code])[0]!, quantidade }))
    return { ...base, marcos, impedimentos, ultimaTransmissaoEm: last?.toISOString() ?? null }
}
