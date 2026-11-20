import mongoose from "mongoose"
import { nextSequence } from "@/lib/db/models/Counter"
import { Quote } from "@/lib/db/models/Quote"
import { logger } from "@/lib/logger"
import { formatQuoteCode, quoteCodeSequence } from "@/features/funnel/utils/quote-code"
import type { Migration } from "./index"

/**
 * Código das cotações (RN-047, v0.44): as cotações gravadas antes do código recebem "COT-000001",
 * "COT-000002"… na ordem de criação, por empresa, pela mesma sequência das novas. Só toca as que
 * não têm código; roda uma vez (marcador em `schema_migrations`).
 */

const MARKER = "quote-codes:backfill"

export async function backfillQuoteCodes(): Promise<number> {
    const db = mongoose.connection.db
    if (!db) return 0
    const markers = db.collection<{ _id: string; em: Date }>("schema_migrations")
    if (await markers.findOne({ _id: MARKER })) return 0
    const missing = (await Quote.find({ $or: [{ codigo: null }, { codigo: { $exists: false } }] })
        .select("_id companyId createdAt")
        .sort({ companyId: 1, createdAt: 1, _id: 1 })
        .lean()) as Array<{ _id: mongoose.Types.ObjectId; companyId: mongoose.Types.ObjectId }>
    for (const quote of missing) {
        const codigo = formatQuoteCode(await nextSequence(quoteCodeSequence(String(quote.companyId))))
        await Quote.updateOne({ _id: quote._id, $or: [{ codigo: null }, { codigo: { $exists: false } }] }, { $set: { codigo } })
    }
    await markers.updateOne({ _id: MARKER }, { $setOnInsert: { em: new Date() } }, { upsert: true })
    if (missing.length) logger.info({ cotacoes: missing.length }, "[migration] Códigos atribuídos às cotações existentes")
    return missing.length
}

export const quoteCodesMigration: Migration = {
    name: "quote-codes",
    async run() {
        try {
            await backfillQuoteCodes()
        } catch (err) {
            logger.error({ err }, "[migration] Falha ao atribuir os códigos das cotações")
        }
    },
}
