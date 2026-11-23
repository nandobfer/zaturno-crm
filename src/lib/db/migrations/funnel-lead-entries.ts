import mongoose from "mongoose"
import { Lead } from "@/lib/db/models/Lead"
import { Role } from "@/lib/db/models/Role"
import { logger } from "@/lib/logger"
import type { Migration } from "./index"

/**
 * Entradas do funil (mensagem, criação manual, importação). Idempotente; roda a cada boot.
 *
 * 1. Índices: o índice único antigo de lead ativo por cliente não filtrava `clientId`, então dois
 *    leads sem cliente colidiriam. Ele é removido e os índices do modelo são (re)criados.
 * 2. Permissões novas (`funnel.create`, `funnel.import`) entram UMA vez nos cargos iniciais já
 *    salvos (Vendedor e Gerente), registradas em `schema_migrations` — se o Admin tirar depois,
 *    a migração não devolve.
 */

export const FUNNEL_ENTRIES_GRANTS: Record<string, readonly string[]> = {
    gerente: ["funnel.create", "funnel.import"],
    vendedor: ["funnel.create"],
}
const GRANTS_MARKER = "funnel-lead-entries:grants"
/** Índice mais antigo (sem filtro de `clientId`); os demais índices antigos saem na migração `funnel-columns`. */
const LEGACY_ACTIVE_LEAD_INDEX = "active_lead_per_client"

async function repairLeadIndexes() {
    const collection = Lead.collection
    const indexes = await collection.indexes().catch(() => [])
    if (indexes.some((index) => index.name === LEGACY_ACTIVE_LEAD_INDEX)) {
        await collection.dropIndex(LEGACY_ACTIVE_LEAD_INDEX)
        logger.info("[migration] Índice antigo de lead ativo removido")
    }
    await Lead.createIndexes()
}

export async function grantFunnelEntryPermissions(): Promise<number> {
    const db = mongoose.connection.db
    if (!db) return 0
    const markers = db.collection<{ _id: string; em: Date }>("schema_migrations")
    if (await markers.findOne({ _id: GRANTS_MARKER })) return 0
    let updated = 0
    for (const [slug, keys] of Object.entries(FUNNEL_ENTRIES_GRANTS)) {
        const result = await Role.updateOne({ slug }, { $addToSet: { permissoes: { $each: [...keys] } } })
        updated += result.modifiedCount ?? 0
    }
    await markers.updateOne({ _id: GRANTS_MARKER }, { $setOnInsert: { em: new Date() } }, { upsert: true })
    if (updated) logger.info({ updated }, "[migration] Permissões de criação/importação de leads concedidas")
    return updated
}

export const funnelLeadEntriesMigration: Migration = {
    name: "funnel-lead-entries",
    async run() {
        // Falha aqui não pode derrubar o app: registra e segue (o próximo boot tenta de novo).
        try {
            await repairLeadIndexes()
        } catch (err) {
            logger.error({ err }, "[migration] Falha ao recriar os índices de leads")
        }
        try {
            await grantFunnelEntryPermissions()
        } catch (err) {
            logger.error({ err }, "[migration] Falha ao conceder as permissões de leads")
        }
    },
}
