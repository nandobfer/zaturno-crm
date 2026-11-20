import mongoose from "mongoose"
import { recordAudit } from "@/lib/audit/record"
import { Role } from "@/lib/db/models/Role"
import { logger } from "@/lib/logger"
import type { Migration } from "./index"

/**
 * Histórico de compras por produto (issue #125): folha nova `purchase_history.import` (importar a
 * planilha do histórico). Os perfis já salvos que importam a planilha de produtos (`products.import`)
 * ganham a folha uma vez. O coringa `*` já cobre tudo. Cada perfil alterado é auditado. Roda UMA vez
 * (marcador em `schema_migrations`): se o administrador retirar a permissão depois, o boot não a devolve.
 */

const AUDIT_USER = "system-migration"
const MARKER = "purchase-history-permissions"
export const PURCHASE_HISTORY_GRANT = { requires: ["products.import"], grant: "purchase_history.import" } as const

export async function grantPurchaseHistoryPermissions(): Promise<number> {
    const db = mongoose.connection.db
    if (!db) return 0
    const markers = db.collection<{ _id: string; em: Date }>("schema_migrations")
    if (await markers.findOne({ _id: MARKER })) return 0
    let updated = 0
    const roles = await Role.find({ $and: PURCHASE_HISTORY_GRANT.requires.map((key) => ({ permissoes: key })), $nor: [{ permissoes: PURCHASE_HISTORY_GRANT.grant }, { permissoes: "*" }] })
        .select({ _id: 1 })
        .lean()
    for (const role of roles) {
        const result = await Role.updateOne({ _id: role._id }, { $addToSet: { permissoes: PURCHASE_HISTORY_GRANT.grant } })
        if (!result.modifiedCount) continue
        updated += 1
        await recordAudit({ userId: AUDIT_USER, entidade: "Perfil", entidadeId: String(role._id), acao: "ATUALIZAR", antes: { permissoes: [] }, depois: { permissoes: [PURCHASE_HISTORY_GRANT.grant] } })
    }
    await markers.updateOne({ _id: MARKER }, { $setOnInsert: { em: new Date() } }, { upsert: true })
    if (updated) logger.info({ updated }, "[migration] Permissão de importar o histórico de compras concedida aos perfis")
    return updated
}

export const purchaseHistoryPermissionsMigration: Migration = {
    name: MARKER,
    async run() {
        try {
            await grantPurchaseHistoryPermissions()
        } catch (err) {
            logger.error({ err }, "[migration] Falha ao conceder a permissão do histórico de compras")
        }
    },
}
