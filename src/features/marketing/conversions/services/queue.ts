import { randomUUID } from "crypto"
import type { ClientSession, Model, Types } from "mongoose"
import { PROCESSING } from "../constants"
import type { QueueMarker } from "../marker"
import { exhausted, nextAttemptAt } from "../utils/retry-policy"

/**
 * Fila das conversões, gravada em `marketing` do próprio registro (evento do lead, compromisso ou processamento). Cada
 * item é reservado de forma atômica; concluir exige o mesmo token, então quem perdeu a reserva não grava nada.
 */
export interface QueueItem {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    marketing?: QueueMarker | null
}

export class LostReservation extends Error {
    constructor() {
        super("Reserva do processamento perdida")
    }
}

/** A fila é operação interna: não conta como edição do registro (`updatedAt`/`updatedBy` da auditoria ficam como estão). */
export const QUEUE_WRITE = { middleware: false } as const

const DONE = { "marketing.estado": "feito", "marketing.token": null, "marketing.reservadaAte": null } as const

/** `where` restringe a fila (ex.: só um modo de processamento). */
export async function claimNext<T extends QueueItem>(model: Model<T>, dueAt: Date, where: object = {}): Promise<{ item: T; token: string } | null> {
    const token = randomUUID()
    const now = Date.now()
    const item = (await model
        .findOneAndUpdate(
            { ...where, "marketing.estado": "pendente", "marketing.proximaEm": { $lte: dueAt }, $or: [{ "marketing.reservadaAte": null }, { "marketing.reservadaAte": { $lte: new Date(now) } }] } as never,
            { $set: { "marketing.token": token, "marketing.reservadaAte": new Date(now + PROCESSING.reservaMs) } } as never,
            { sort: { "marketing.proximaEm": 1, _id: 1 }, returnDocument: "after", ...QUEUE_WRITE },
        )
        .lean()) as T | null
    return item ? { item, token } : null
}

const held = (item: QueueItem, token: string) => ({ _id: item._id, companyId: item.companyId, "marketing.estado": "pendente", "marketing.token": token })

/** Relê o item dentro da transação; sem a reserva, desiste. */
export async function readHeld<T extends QueueItem>(model: Model<T>, item: T, token: string, session?: ClientSession): Promise<T> {
    const current = (await model.findOne(held(item, token) as never, null, { session }).lean()) as T | null
    if (!current) throw new LostReservation()
    return current
}

/** Grava num item ainda reservado; sem a reserva, desiste. */
export async function updateHeld<T extends QueueItem>(model: Model<T>, item: T, token: string, $set: object, session?: ClientSession): Promise<void> {
    const result = await model.updateOne(held(item, token) as never, { $set } as never, { session, ...QUEUE_WRITE })
    if (result.matchedCount === 0) throw new LostReservation()
}

export async function finish<T extends QueueItem>(model: Model<T>, item: T, token: string, extra: { $set?: object; $pull?: object } = {}, session?: ClientSession): Promise<void> {
    const result = await model.updateOne(held(item, token) as never, { ...extra, $set: { ...extra.$set, ...DONE } } as never, { session, ...QUEUE_WRITE })
    if (result.matchedCount === 0) throw new LostReservation()
}

/** Espera uma dependência (outro fato do lead, origem em associação) sem contar como falha. */
export async function postpone<T extends QueueItem>(model: Model<T>, item: T, token: string, now: Date): Promise<void> {
    await model.updateOne(held(item, token) as never, { $set: { "marketing.proximaEm": new Date(now.getTime() + PROCESSING.esperaInicialMs), "marketing.token": null, "marketing.reservadaAte": null } } as never, QUEUE_WRITE)
}

/** Registra a falha. `definitiva` = não repete mais. Quem perdeu a reserva não grava. */
export async function registerFailure<T extends QueueItem>(model: Model<T>, item: T, token: string, now: Date, session?: ClientSession): Promise<{ tentativas: number; definitiva: boolean }> {
    const tentativas = (item.marketing?.tentativas ?? 0) + 1
    const definitiva = exhausted(tentativas)
    const result = await model.updateOne(
        held(item, token) as never,
        { $set: { "marketing.tentativas": tentativas, "marketing.token": null, "marketing.reservadaAte": null, "marketing.proximaEm": nextAttemptAt(tentativas, now), ...(definitiva ? { "marketing.estado": "falha" } : {}) } } as never,
        { session, ...QUEUE_WRITE },
    )
    if (result.matchedCount === 0) throw new LostReservation()
    return { tentativas, definitiva }
}
