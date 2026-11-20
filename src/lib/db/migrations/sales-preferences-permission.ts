import mongoose from "mongoose"
import { recordAudit } from "@/lib/audit/record"
import { Role } from "@/lib/db/models/Role"
import { logger } from "@/lib/logger"
import { WILDCARD } from "@/lib/permissions/catalog"
import type { Migration } from "./index"

/**
 * Preferências de vendas da empresa (issue #123): concede `settings.sales.preferences.edit` (exibir e
 * contabilizar as canceladas no histórico do cliente) aos perfis que já editam os modelos de
 * proposta (`settings.sales.edit`). Roda UMA vez (marcador em `schema_migrations`); só operações
 * diretas no modelo (sem serviços). Auditado.
 */

const MARKER = "sales-preferences-permission"
const AUDIT_USER = "system-migration"
const KEY = "settings.sales.preferences.edit"
const REQUIRES = "settings.sales.edit"

export async function grantSalesPreferencesPermission(): Promise<number> {
    const db = mongoose.connection.db
    if (!db) return 0
    const markers = db.collection<{ _id: string; em: Date }>("schema_migrations")
    if (await markers.findOne({ _id: MARKER })) return 0

    const roles = await Role.find({ permissoes: { $ne: WILDCARD } })
        .select({ _id: 1, permissoes: 1 })
        .lean()
    let updated = 0
    for (const role of roles) {
        const current = new Set((role.permissoes ?? []).map(String))
        if (!current.has(REQUIRES) || current.has(KEY)) continue
        const result = await Role.updateOne({ _id: role._id }, { $addToSet: { permissoes: KEY } })
        if (!result.modifiedCount) continue
        updated += 1
        await recordAudit({ userId: AUDIT_USER, entidade: "Perfil", entidadeId: String(role._id), acao: "ATUALIZAR", antes: { permissoes: [] }, depois: { permissoes: [KEY] } })
    }

    await markers.updateOne({ _id: MARKER }, { $setOnInsert: { em: new Date() } }, { upsert: true })
    if (updated) logger.info({ updated }, "[migration] Permissão das preferências de vendas concedida")
    return updated
}

export const salesPreferencesPermissionMigration: Migration = {
    name: MARKER,
    async run() {
        try {
            await grantSalesPreferencesPermission()
        } catch (err) {
            logger.error({ err }, "[migration] Falha ao conceder a permissão das preferências de vendas")
        }
    },
}
