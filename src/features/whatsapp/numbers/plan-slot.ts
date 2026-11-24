import mongoose, { Types } from "mongoose"
import { DomainError } from "@/lib/auth/company-route"
import { assertCanAdd } from "@/features/company-plan/services/plan-limits"

/** O _id único do Mongo serializa o saldo e a gravação, inclusive entre instâncias. */
export async function withNumberPlanSlot<T>(companyId: string, write: () => Promise<T>): Promise<T> {
    const locks = mongoose.connection.db!.collection<{ _id: Types.ObjectId; owner: Types.ObjectId; desde: Date }>("whatsapp_number_plan_locks")
    const _id = new Types.ObjectId(companyId)
    const owner = new Types.ObjectId()
    try {
        await locks.insertOne({ _id, owner, desde: new Date() })
    } catch (error) {
        if ((error as { code?: number })?.code === 11000) throw new DomainError(409, "Outro número está sendo ativado ou cadastrado. Tente novamente em instantes.", "WHATSAPP_NUMBER_CHANGE_IN_PROGRESS")
        throw error
    }
    try {
        await assertCanAdd(companyId, "numeros_whatsapp")
        return await write()
    } finally {
        await locks.deleteOne({ _id, owner })
    }
}
