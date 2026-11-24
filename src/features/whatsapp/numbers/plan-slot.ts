import mongoose, { Types, type ClientSession } from "mongoose"
import { assertCanAdd } from "@/features/company-plan/services/plan-limits"

/** O Mongo aborta a transação interrompida; o documento por empresa não é uma trava persistente. */
export async function withNumberPlanSlot<T>(companyId: string, write: (session: ClientSession) => Promise<T>): Promise<T> {
    const locks = mongoose.connection.db!.collection<{ _id: Types.ObjectId; revision?: number }>("whatsapp_number_plan_locks")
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
        await assertCanAdd(companyId, "numeros_whatsapp", 1, { session })
        return write(session)
    }, { readConcern: { level: "snapshot" }, writeConcern: { w: "majority" }, readPreference: "primary" }))
}
