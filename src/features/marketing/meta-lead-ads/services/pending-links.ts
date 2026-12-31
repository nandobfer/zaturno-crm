import type { ClientSession } from "mongoose"
import { MarketingMetaReceipt } from "@/lib/db/models/MarketingMetaReceipt"

/** Recebimento que perdeu os dados da Meta no meio de um vínculo volta à fila só para concluir a carteira e os avisos. */
export async function keepPendingLinks(where: object, now: Date, session?: ClientSession): Promise<void> {
    await MarketingMetaReceipt.updateMany({ ...where, vinculoContatoId: { $ne: null }, leadgenId: null, proximaEm: null }, { $set: { proximaEm: now } }, { session })
}
