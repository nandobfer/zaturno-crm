import mongoose from "mongoose"
import { recordAudit } from "@/lib/audit/record"
import { Role } from "@/lib/db/models/Role"
import { logger } from "@/lib/logger"
import { WILDCARD } from "@/lib/permissions/catalog"
import type { Migration } from "./index"

/**
 * Ignorar alertas em lote (#287): `alerts.bulk_ignore` no Gerente que já ignora alertas (`alerts.resolve`).
 * Roda depois da `alerts-permissions`, então no primeiro deploy o Gerente já tem o requisito.
 * Roda UMA vez (marcador em `schema_migrations`): se o Admin tirar a chave depois, ela não volta. Auditado.
 */

const MARKER = "alerts-bulk-ignore-permission"
const AUDIT_USER = "system-migration"
const KEY = "alerts.bulk_ignore"

export async function grantAlertsBulkIgnorePermission(): Promise<number> {
    const db = mongoose.connection.db
    if (!db) return 0
    const markers = db.collection<{ _id: string; em: Date }>("schema_migrations")
    if (await markers.findOne({ _id: MARKER })) return 0

    const roles = await Role.find({ permissoes: { $ne: WILDCARD } })
        .select({ _id: 1, slug: 1, permissoes: 1 })
        .lean()
    let updated = 0
    for (const role of roles) {
        const current = (role.permissoes ?? []).map(String)
        if (role.slug !== "gerente" || !current.includes("alerts.resolve") || current.includes(KEY)) continue
        const result = await Role.updateOne({ _id: role._id }, { $addToSet: { permissoes: { $each: [KEY] } } })
        if (!result.modifiedCount) continue
        updated += 1
        await recordAudit({ userId: AUDIT_USER, entidade: "Perfil", entidadeId: String(role._id), acao: "ATUALIZAR", antes: { permissoes: [] }, depois: { permissoes: [KEY] } })
    }

    await markers.updateOne({ _id: MARKER }, { $setOnInsert: { em: new Date() } }, { upsert: true })
    if (updated) logger.info({ updated }, "[migration] Permissão de ignorar alertas em lote concedida")
    return updated
}

export const alertsBulkIgnorePermissionMigration: Migration = {
    name: MARKER,
    async run() {
        try {
            await grantAlertsBulkIgnorePermission()
        } catch (err) {
            // Sem o marcador, o próximo boot tenta de novo.
            logger.error({ err }, "[migration] Falha ao conceder a permissão de ignorar alertas em lote")
        }
    },
}
