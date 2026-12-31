import { Types, type ClientSession } from "mongoose"
import { MarketingConversion, type IMarketingConversion } from "@/lib/db/models/MarketingConversion"
import { occurrenceIdentity } from "../utils/occurrence-identity"
import { mergeDispatches } from "./meta-dispatch"
import { closePendingDeliveries } from "./occurrence-service"

/** Marcos já contados na telemetria: passam a quem ficou. */
const COUNTERS = ["avaliacaoContadaEm", "metaContadaEm", "metaAceitaEm", "metaWebContadaEm", "metaWebAceitaEm"] as const

/** Vale o marco vigente; entre dois iguais, o que aconteceu primeiro. */
const prefers = (a: IMarketingConversion, b: IMarketingConversion) => (a.vigente !== b.vigente ? a.vigente : a.ocorridaEm.getTime() <= b.ocorridaEm.getTime())

/**
 * Lead absorvido (ZC-95): as ocorrências passam ao sobrevivente com o mesmo id, versão e vencimento. Marco que existe nos
 * dois vira um só; o outro fica guardado, apontando para o que valeu.
 */
export async function mergeConversions(companyId: string, from: Types.ObjectId, to: Types.ObjectId, session?: ClientSession, now = new Date()): Promise<void> {
    const company = new Types.ObjectId(companyId)
    const docs = (await MarketingConversion.find({ companyId: company, leadId: from }, null, { session }).lean()) as IMarketingConversion[]
    for (const doc of docs) {
        const moved = { $set: { leadId: to } as Partial<IMarketingConversion>, $addToSet: { leadsOriginais: from } }
        if (doc.consolidadaEm) {
            await MarketingConversion.updateOne({ _id: doc._id, companyId: company }, moved, { session })
            continue
        }
        const identidade = occurrenceIdentity({ acontecimento: doc.acontecimento, leadId: to, referencia: doc.referencia, appointmentId: doc.appointmentId, submissaoId: doc.submissaoId })
        const twin = identidade === doc.identidade ? null : ((await MarketingConversion.findOne({ companyId: company, identidade }, null, { session }).lean()) as IMarketingConversion | null)
        const winner = twin && !prefers(doc, twin) ? twin : doc
        const loser = !twin ? null : winner === doc ? twin : doc
        // O perdedor libera a identidade antes de o vencedor assumi-la (índice único).
        if (loser) {
            await MarketingConversion.updateOne(
                { _id: loser._id, companyId: company },
                { $set: { identidade: `${identidade}:consolidada:${String(loser._id)}`, leadId: to, vigente: false, situacao: "substituido", impedimentos: [], consolidadaEm: winner._id }, ...(loser === doc ? { $addToSet: moved.$addToSet } : {}) },
                { session },
            )
            await closePendingDeliveries(company, [loser._id], "substituido", now, session)
            await mergeDispatches(company, loser._id, winner._id, session)
            const counted = Object.fromEntries(COUNTERS.flatMap((field) => (loser[field] && !winner[field] ? [[field, loser[field]]] : [])))
            const google = { ...(loser.marcosFormulario?.length ? { marcosFormulario: { $each: loser.marcosFormulario } } : {}), googleContadas: { $each: loser.googleContadas ?? [] }, googleProcessadas: { $each: loser.googleProcessadas ?? [] } }
            await MarketingConversion.updateOne({ _id: winner._id, companyId: company }, { ...(Object.keys(counted).length > 0 ? { $set: counted } : {}), $addToSet: google }, { session })
        }
        if (winner === doc) await MarketingConversion.updateOne({ _id: doc._id, companyId: company }, { $set: { ...moved.$set, identidade }, $addToSet: moved.$addToSet }, { session })
    }
}
