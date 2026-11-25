import mongoose from "mongoose"
import { Client } from "@/lib/db/models/Client"
import { logger } from "@/lib/logger"
import type { Migration } from "./index"

/**
 * Documento opcional do cliente (ZC-43): o índice único `{ companyId, documento }` passa a ser parcial (só documento
 * do tipo string), para vários clientes sem documento conviverem na mesma empresa. O Mongoose cria índices, mas nunca
 * troca as opções de um existente: o antigo (mesmo nome, sem filtro parcial) sai explicitamente e o novo é criado.
 *
 * Idempotente pelo estado do índice (sem marcador). Roda ANTES de `branch-erp-index`, que chama `Client.createIndexes()`
 * a cada boot: com o índice antigo ainda lá, aquela criação falharia (`IndexOptionsConflict`) e derrubaria o boot.
 * Erros são relançados (`runMigrations` interrompe o boot), nunca só logados.
 */

export const CLIENT_DOCUMENT_INDEX = "companyId_1_documento_1"

export async function migrateClientDocumentIndex(): Promise<boolean> {
    const db = mongoose.connection.db
    if (!db) return false
    const collection = db.collection("clients")
    const existing = (await collection.indexes().catch(() => [])) as Array<{ name?: string; partialFilterExpression?: unknown }>
    const legacy = existing.find((index) => index.name === CLIENT_DOCUMENT_INDEX && !index.partialFilterExpression)
    if (legacy) await collection.dropIndex(CLIENT_DOCUMENT_INDEX)
    await Client.createIndexes()
    if (legacy) logger.info("[migration] Índice do documento do cliente trocado pelo parcial (documento opcional)")
    return Boolean(legacy)
}

export const clientOptionalDocumentMigration: Migration = {
    name: "client-optional-document",
    run: async () => {
        await migrateClientDocumentIndex()
    },
}
