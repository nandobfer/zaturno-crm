import mongoose, { type Types } from "mongoose"
import { Campaign } from "@/lib/db/models/Campaign"
import { Conversation } from "@/lib/db/models/Conversation"
import { WhatsAppNumber } from "@/lib/db/models/WhatsAppNumber"
import { logger } from "@/lib/logger"
import { linkUnassignedToNumber } from "@/features/whatsapp/numbers/link-number"
import type { Migration } from "./index"

/**
 * Vários números de WhatsApp por empresa (ZC-37). Roda UMA vez (marcador em `schema_migrations`), idempotente:
 *
 * 1. `whatsapp_numbers`: `ativo: true` e `rotulo: null` onde faltam;
 * 2. a empresa que tinha um número (o único possível antes) liga a ele o que dependia do "número da empresa": as
 *    conversas, as campanhas, o resumo matinal, o lembrete de visita e o envio de propostas e cotações — só onde o
 *    campo ainda está vazio. Empresa sem número fica com `null` (conversas antigas sem número, compositor bloqueado);
 * 3. troca os índices únicos: `whatsapp_numbers` de `{ companyId }` para `{ companyId, phoneNumberId }` e
 *    `conversations` de `{ companyId, contactId }` para `{ companyId, contactId, whatsappNumberId }`. O Mongoose cria
 *    índices, mas nunca remove: os antigos só saem depois do vínculo e da criação dos novos.
 */

const MARKER = "whatsapp-multi-numbers"
const LEGACY_NUMBER_INDEX = "companyId_1"
const LEGACY_CONVERSATION_INDEX = "companyId_1_contactId_1"

export interface MultiNumbersReport {
    empresasComNumero: number
    conversas: number
    campanhas: number
    configuracoes: number
}

async function dropIndexIfPresent(collectionName: string, indexName: string): Promise<void> {
    const db = mongoose.connection.db
    if (!db) return
    const collection = db.collection(collectionName)
    try {
        const existing = await collection.indexes()
        if (existing.some((index) => index.name === indexName)) await collection.dropIndex(indexName)
    } catch (error) {
        // Coleção/índice inexistente (inclusive se outra instância acabou de removê-lo).
        if (!(error && typeof error === "object" && "code" in error && (error.code === 26 || error.code === 27))) throw error
    }
}

export async function migrateWhatsAppMultiNumbers(): Promise<MultiNumbersReport | null> {
    const db = mongoose.connection.db
    if (!db) return null
    const markers = db.collection<{ _id: string; em: Date }>("schema_migrations")
    if (await markers.findOne({ _id: MARKER })) return null

    await WhatsAppNumber.updateMany({ ativo: { $exists: false } }, { $set: { ativo: true } })
    await WhatsAppNumber.updateMany({ rotulo: { $exists: false } }, { $set: { rotulo: null } })

    const numbers = (await WhatsAppNumber.find({}).select({ _id: 1, companyId: 1, createdAt: 1 }).sort({ createdAt: 1 }).lean()) as Array<{ _id: Types.ObjectId; companyId: Types.ObjectId }>
    const firstByCompany = new Map<string, { _id: Types.ObjectId; companyId: Types.ObjectId }>()
    for (const number of numbers) if (!firstByCompany.has(String(number.companyId))) firstByCompany.set(String(number.companyId), number)

    const report: MultiNumbersReport = { empresasComNumero: firstByCompany.size, conversas: 0, campanhas: 0, configuracoes: 0 }
    for (const number of firstByCompany.values()) {
        const linked = await linkUnassignedToNumber(number.companyId, number._id)
        report.conversas += linked.conversas
        report.campanhas += linked.campanhas
        report.configuracoes += linked.configuracoes
    }

    await WhatsAppNumber.createIndexes()
    await Conversation.createIndexes()
    await Campaign.createIndexes()
    await dropIndexIfPresent("whatsapp_numbers", LEGACY_NUMBER_INDEX)
    await dropIndexIfPresent("conversations", LEGACY_CONVERSATION_INDEX)

    await markers.updateOne({ _id: MARKER }, { $setOnInsert: { em: new Date() } }, { upsert: true })
    logger.info(report, "[migration] Vários números de WhatsApp por empresa aplicados")
    return report
}

export const whatsappMultiNumbersMigration: Migration = {
    name: MARKER,
    async run() {
        try {
            await migrateWhatsAppMultiNumbers()
        } catch (err) {
            logger.error({ err }, "[migration] Falha ao aplicar os vários números de WhatsApp por empresa")
            throw err
        }
    },
}
