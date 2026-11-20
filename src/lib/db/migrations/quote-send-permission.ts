import mongoose from "mongoose"
import { recordAudit } from "@/lib/audit/record"
import { Role } from "@/lib/db/models/Role"
import { logger } from "@/lib/logger"
import type { Migration } from "./index"

/**
 * Envio direto da cotação (v0.44): folha nova `quotes.send`. Os perfis já salvos que criam
 * cotações (`quotes.edit` — Gerente e Vendedor) ganham a permissão, UMA vez (marcador em
 * `schema_migrations`); o coringa `*` já cobre tudo. Cada perfil alterado é auditado.
 */

const AUDIT_USER = "system-migration"
const MARKER = "quote-send-permission:grants"
const GRANT = "quotes.send"

export async function grantQuoteSendPermission(): Promise<number> {
    const db = mongoose.connection.db
    if (!db) return 0
    const markers = db.collection<{ _id: string; em: Date }>("schema_migrations")
    if (await markers.findOne({ _id: MARKER })) return 0
    let updated = 0
    const roles = await Role.find({ permissoes: "quotes.edit", $nor: [{ permissoes: GRANT }, { permissoes: "*" }] })
        .select({ _id: 1 })
        .lean()
    for (const role of roles) {
        const result = await Role.updateOne({ _id: role._id }, { $addToSet: { permissoes: GRANT } })
        if (!result.modifiedCount) continue
        updated += 1
        await recordAudit({ userId: AUDIT_USER, entidade: "Perfil", entidadeId: String(role._id), acao: "ATUALIZAR", antes: { permissoes: [] }, depois: { permissoes: [GRANT] } })
    }
    await markers.updateOne({ _id: MARKER }, { $setOnInsert: { em: new Date() } }, { upsert: true })
    if (updated) logger.info({ updated }, "[migration] Permissão de enviar cotação concedida aos perfis")
    return updated
}

export const quoteSendPermissionMigration: Migration = {
    name: "quote-send-permission",
    async run() {
        try {
            await grantQuoteSendPermission()
        } catch (err) {
            logger.error({ err }, "[migration] Falha ao conceder a permissão de enviar cotação")
        }
    },
}
