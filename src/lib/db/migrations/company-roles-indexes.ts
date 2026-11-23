import mongoose from "mongoose"
import { Role } from "@/lib/db/models/Role"
import { logger } from "@/lib/logger"
import type { Migration } from "./index"

/**
 * Perfis da empresa (ZC-26): o `slug` deixa de ser único na coleção inteira e passa a ser único por
 * `{ companyId, slug }` (os globais caem no par `null` + slug, então continuam únicos entre si). O índice antigo
 * `slug_1` precisa sair explicitamente — o Mongoose cria índices, mas nunca remove. Roda UMA vez (marcador em
 * `schema_migrations`); sem o marcador, o próximo boot tenta de novo.
 */

const MARKER = "company-roles-indexes"
const LEGACY_INDEX = "slug_1"

export async function migrateCompanyRoleIndexes(): Promise<boolean> {
    const db = mongoose.connection.db
    if (!db) return false
    const markers = db.collection<{ _id: string; em: Date }>("schema_migrations")
    if (await markers.findOne({ _id: MARKER })) return false

    const collection = db.collection("roles")
    const existing = await collection.indexes().catch(() => [] as Array<{ name?: string }>)
    if (existing.some((index) => index.name === LEGACY_INDEX)) await collection.dropIndex(LEGACY_INDEX)
    await Role.createIndexes()

    await markers.updateOne({ _id: MARKER }, { $setOnInsert: { em: new Date() } }, { upsert: true })
    logger.info("[migration] Índices dos perfis da empresa aplicados")
    return true
}

export const companyRolesIndexesMigration: Migration = {
    name: MARKER,
    async run() {
        try {
            await migrateCompanyRoleIndexes()
        } catch (err) {
            logger.error({ err }, "[migration] Falha ao aplicar os índices dos perfis da empresa")
        }
    },
}
