import mongoose, { Types, type ClientSession } from "mongoose"
import type { PlanTotalFeatureId } from "@/features/plans/features"
import { assertCanAdd } from "./plan-limits"

/**
 * Trava de vaga de uma feature de total (números de WhatsApp, instâncias de WhatsApp Web): a conferência final do limite
 * e a gravação rodam na mesma transação, depois de escrever no documento da empresa em `lockCollection`. Duas operações
 * simultâneas da mesma empresa entram em conflito e o Mongo repete a perdedora, que conta de novo e vê a vaga usada.
 * O Mongo aborta a transação interrompida; o documento por empresa não é uma trava persistente.
 */
export async function withTotalPlanSlot<T>(
    companyId: string,
    feature: PlanTotalFeatureId,
    lockCollection: string,
    write: (session: ClientSession) => Promise<T>,
): Promise<T> {
    const locks = mongoose.connection.db!.collection<{ _id: Types.ObjectId; revision?: number }>(lockCollection)
    const _id = new Types.ObjectId(companyId)
    try {
        await locks.updateOne({ _id }, { $setOnInsert: { revision: 0 } }, { upsert: true })
    } catch (error) {
        // Duas primeiras operações podem tentar inicializar o mesmo documento.
        if ((error as { code?: number })?.code !== 11000) throw error
    }
    return mongoose.connection.getClient().withSession((session) => session.withTransaction(async () => {
        // Escrever antes de contar força conflito/retry entre transações concorrentes da empresa.
        await locks.updateOne({ _id }, { $inc: { revision: 1 }, $unset: { owner: "", desde: "" } }, { session })
        await assertCanAdd(companyId, feature, 1, { session })
        return write(session)
    }, { readConcern: { level: "snapshot" }, writeConcern: { w: "majority" }, readPreference: "primary" }))
}
