import type { Types } from "mongoose"
import { MarketingConversion } from "@/lib/db/models/MarketingConversion"
import { observeMetaAcceptance, observeMetaFact } from "@/lib/analytics/metrics"
import { loggerFor } from "@/lib/logger"

/** Contagem única de cada resultado comercial na telemetria da Meta (ZC-100). Falhar aqui nunca interrompe o envio. */

/**
 * `true` só na primeira vez que o resultado passa por este marco. Conta na ocorrência que vale: a consolidada por mescla
 * aponta para a que ficou, e uma mescla ao mesmo tempo ou leva o marcador ou faz esta gravação seguir para a outra.
 */
async function firstTime(companyId: Types.ObjectId, conversionId: Types.ObjectId, marco: "metaContadaEm" | "metaAceitaEm"): Promise<boolean> {
    const now = new Date()
    const [open, $set] = marco === "metaAceitaEm" ? [{ metaContadaEm: { $ne: null }, metaAceitaEm: null }, { metaAceitaEm: now }] : [{ metaContadaEm: null }, { metaContadaEm: now }]
    try {
        let current: Types.ObjectId | null = conversionId
        while (current) {
            if ((await MarketingConversion.updateOne({ _id: current, companyId, consolidadaEm: null, ...open }, { $set })).matchedCount === 1) return true
            const doc = (await MarketingConversion.findOne({ _id: current, companyId }, "consolidadaEm").lean()) as { consolidadaEm?: Types.ObjectId | null } | null
            current = doc?.consolidadaEm ?? null
        }
        return false
    } catch (error) {
        loggerFor({ companyId: String(companyId), module: "marketing" }).warn({ err: error }, "[marketing] Fato da Meta não contado")
        return false
    }
}

/** Cada resultado entra uma vez no total de marcos. `seconds` = `null` quando a duração do envio não é conhecida. */
export async function countConclusion(companyId: Types.ObjectId, conversionId: Types.ObjectId, situacao: string, ocorridaEm: Date, seconds: number | null): Promise<void> {
    if (await firstTime(companyId, conversionId, "metaContadaEm")) observeMetaFact(situacao, ocorridaEm, seconds)
}

/** Sempre depois de `countConclusion`: só conta o aceite de um marco que já está no total. */
export async function countAcceptance(companyId: Types.ObjectId, conversionId: Types.ObjectId): Promise<void> {
    if (await firstTime(companyId, conversionId, "metaAceitaEm")) observeMetaAcceptance()
}
