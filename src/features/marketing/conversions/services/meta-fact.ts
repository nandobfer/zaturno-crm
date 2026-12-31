import type { Types } from "mongoose"
import { MarketingConversion } from "@/lib/db/models/MarketingConversion"
import { observeConversion, observeMetaAcceptance, observeMetaFact, observeMetaWebAcceptance, observeMetaWebFact } from "@/lib/analytics/metrics"
import { loggerFor } from "@/lib/logger"

/** Contagem única de cada resultado comercial na telemetria: na avaliação local e em cada conector da Meta (ZC-100 e ZC-99). Falhar aqui nunca interrompe o processamento. */

const MARKS = { local: { contada: "avaliacaoContadaEm", aceita: null }, whatsapp: { contada: "metaContadaEm", aceita: "metaAceitaEm" }, web: { contada: "metaWebContadaEm", aceita: "metaWebAceitaEm" } } as const
type Marks = (typeof MARKS)[keyof typeof MARKS]

/**
 * `true` só na primeira vez que o resultado passa por este marco. Conta na ocorrência que vale: a consolidada por mescla
 * aponta para a que ficou, e uma mescla ao mesmo tempo ou leva o marcador ou faz esta gravação seguir para a outra.
 */
async function firstTime(companyId: Types.ObjectId, conversionId: Types.ObjectId, { contada, aceita }: Marks, marco: "contada" | "aceita"): Promise<boolean> {
    const now = new Date()
    const [open, $set] = marco === "aceita" && aceita ? [{ [contada]: { $ne: null }, [aceita]: null }, { [aceita]: now }] : [{ [contada]: null }, { [contada]: now }]
    try {
        let current: Types.ObjectId | null = conversionId
        while (current) {
            if ((await MarketingConversion.updateOne({ _id: current, companyId, consolidadaEm: null, ...open }, { $set })).matchedCount === 1) return true
            const doc = (await MarketingConversion.findOne({ _id: current, companyId }, "consolidadaEm").lean()) as { consolidadaEm?: Types.ObjectId | null } | null
            current = doc?.consolidadaEm ?? null
        }
        return false
    } catch (error) {
        loggerFor({ companyId: String(companyId), module: "marketing" }).warn({ err: error }, "[marketing] Fato não contado na telemetria")
        return false
    }
}

/** Avaliação local: a ocorrência entra uma vez, mesmo reavaliada. As tentativas são contadas à parte. */
export async function countEvaluation(companyId: Types.ObjectId, conversionId: Types.ObjectId, situacao: Parameters<typeof observeConversion>[0], ocorridaEm: Date, seconds: number): Promise<void> {
    if (await firstTime(companyId, conversionId, MARKS.local, "contada")) observeConversion(situacao, seconds, ocorridaEm)
}

/** Cada resultado entra uma vez no total de marcos. `seconds` = `null` quando a duração do envio não é conhecida. */
export async function countConclusion(companyId: Types.ObjectId, conversionId: Types.ObjectId, situacao: string, ocorridaEm: Date, seconds: number | null): Promise<void> {
    if (await firstTime(companyId, conversionId, MARKS.whatsapp, "contada")) observeMetaFact(situacao, ocorridaEm, seconds)
}

/** Sempre depois de `countConclusion`: só conta o aceite de um marco que já está no total. */
export async function countAcceptance(companyId: Types.ObjectId, conversionId: Types.ObjectId): Promise<void> {
    if (await firstTime(companyId, conversionId, MARKS.whatsapp, "aceita")) observeMetaAcceptance()
}

/** Os mesmos marcos na Meta Ads (ZC-99), sem misturar com os do WhatsApp. */
export async function countWebConclusion(companyId: Types.ObjectId, conversionId: Types.ObjectId, situacao: string, ocorridaEm: Date, seconds: number | null): Promise<void> {
    if (await firstTime(companyId, conversionId, MARKS.web, "contada")) observeMetaWebFact(situacao, ocorridaEm, seconds)
}

export async function countWebAcceptance(companyId: Types.ObjectId, conversionId: Types.ObjectId): Promise<void> {
    if (await firstTime(companyId, conversionId, MARKS.web, "aceita")) observeMetaWebAcceptance()
}
