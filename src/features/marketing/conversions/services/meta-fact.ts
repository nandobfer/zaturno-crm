import type { Types } from "mongoose"
import { MarketingConversion } from "@/lib/db/models/MarketingConversion"
import { observeMetaAcceptance } from "@/lib/analytics/metrics"
import { loggerFor } from "@/lib/logger"

/** Contagem única de cada resultado comercial na telemetria da Meta (ZC-100). Falhar aqui nunca interrompe o envio. */

/** `true` só na primeira vez que a ocorrência passa por este marco. */
export async function firstTime(companyId: Types.ObjectId, conversionId: Types.ObjectId, marco: "metaContadaEm" | "metaAceitaEm"): Promise<boolean> {
    const now = new Date()
    const [open, $set] = marco === "metaAceitaEm" ? [{ metaAceitaEm: null }, { metaAceitaEm: now }] : [{ metaContadaEm: null }, { metaContadaEm: now }]
    try {
        return (await MarketingConversion.updateOne({ _id: conversionId, companyId, ...open }, { $set })).matchedCount === 1
    } catch (error) {
        loggerFor({ companyId: String(companyId), module: "marketing" }).warn({ err: error }, "[marketing] Fato da Meta não contado")
        return false
    }
}

export async function countAcceptance(companyId: Types.ObjectId, conversionId: Types.ObjectId): Promise<void> {
    if (await firstTime(companyId, conversionId, "metaAceitaEm")) observeMetaAcceptance()
}
