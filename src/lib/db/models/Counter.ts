import mongoose, { Schema, type Model } from "mongoose"

/**
 * Sequências atômicas (`counters`): `_id` = nome da sequência, sempre prefixado pela empresa
 * quando é de uma empresa (ex.: `proposal:{companyId}`).
 */
export interface ICounter {
    _id: string
    seq: number
}

const counterSchema = new Schema<ICounter>({ _id: { type: String, required: true }, seq: { type: Number, default: 0 } }, { collection: "counters", versionKey: false })

export const Counter: Model<ICounter> = (mongoose.models.Counter as Model<ICounter>) || mongoose.model<ICounter>("Counter", counterSchema)

/** Próximo número da sequência (1, 2, 3…), sem colisão entre requisições simultâneas. */
export async function nextSequence(name: string): Promise<number> {
    const row = await Counter.findOneAndUpdate({ _id: name }, { $inc: { seq: 1 } }, { upsert: true, returnDocument: "after" }).lean()
    return row!.seq
}
