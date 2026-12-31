import { MarketingSubmission, type IMarketingSubmission } from "@/lib/db/models/MarketingSubmission"
import { addDays, type RetentionPolicy } from "../../utils/expiration"
import { SUBMISSION_PROCESSING } from "../constants"
import { publishSubmissionChange } from "./site-events"
import { processSubmission } from "./submission-processor"

/** Passo dos envios de formulário na rotina `marketing-retencao` (ZC-94): retoma os parados e descarta os vencidos. */
export async function recoverSubmissions(policy: RetentionPolicy, now = new Date(), deadline = Number.POSITIVE_INFINITY): Promise<{ retomados: number; descartados: number }> {
    const expired = (await MarketingSubmission.find({ estado: "pendente", dadosVencemEm: { $lte: now } }).limit(SUBMISSION_PROCESSING.lote).select("_id companyId filialId").lean()) as Array<Pick<IMarketingSubmission, "_id" | "companyId" | "filialId">>
    let descartados = 0
    for (const row of expired) {
        const result = await MarketingSubmission.updateOne(
            { _id: row._id, companyId: row.companyId, estado: "pendente" },
            { $set: { estado: "descartada", dados: null, "atribuicao.estado": "descartada", "atribuicao.dados": null, concluidaEm: now } },
        )
        descartados += result.modifiedCount
        if (result.modifiedCount > 0) await publishSubmissionChange(row)
    }
    // A pendência comercial pode durar mais que as evidências: os sinais do clique saem antes.
    await MarketingSubmission.updateMany(
        { estado: "pendente", "atribuicao.estado": "pendente", recebidaEm: { $lte: addDays(now, -policy.prazos.retencaoEvidencias) } },
        { $set: { "atribuicao.estado": "descartada", "atribuicao.dados": null } },
    )

    const rows = (await MarketingSubmission.find({ estado: "processando", proximaEm: { $lte: now }, $or: [{ reservadaAte: null }, { reservadaAte: { $lte: now } }] })
        .sort({ proximaEm: 1 })
        .limit(SUBMISSION_PROCESSING.lote)
        .select("_id companyId")
        .lean()) as Array<Pick<IMarketingSubmission, "_id" | "companyId">>
    let retomados = 0
    for (const row of rows) {
        if (Date.now() >= deadline) break
        if (await processSubmission(row._id, row.companyId, { now, recovering: true })) retomados++
    }
    return { retomados, descartados }
}
