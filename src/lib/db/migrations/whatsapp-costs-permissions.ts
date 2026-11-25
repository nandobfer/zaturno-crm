import mongoose from "mongoose"
import { recordAudit } from "@/lib/audit/record"
import { Role } from "@/lib/db/models/Role"
import { logger } from "@/lib/logger"
import { WILDCARD } from "@/lib/permissions/catalog"
import type { Migration } from "./index"

/**
 * Custos do WhatsApp (ZC-45): quem já vê o WhatsApp da empresa (`settings.whatsapp.view`) passa a ver os custos
 * (`settings.whatsapp.costs.view`), nos perfis globais e nos perfis de empresa. Definir limites
 * (`settings.whatsapp.costs.edit`) não é concedido: fica com o coringa do Admin até alguém marcar. Roda UMA vez
 * (marcador em `schema_migrations`), com `$addToSet` e auditoria `Perfil`.
 */

const MARKER = "whatsapp-costs-permissions"
const AUDIT_USER = "system-migration"
const REQUIRES = "settings.whatsapp.view"
const GRANT = "settings.whatsapp.costs.view"

export async function grantWhatsAppCostsPermissions(): Promise<number> {
    const db = mongoose.connection.db
    if (!db) return 0
    const markers = db.collection<{ _id: string; em: Date }>("schema_migrations")
    if (await markers.findOne({ _id: MARKER })) return 0

    const roles = await Role.find({ permissoes: { $in: [REQUIRES], $nin: [GRANT, WILDCARD] } })
        .select({ _id: 1, companyId: 1 })
        .lean()
    let updated = 0
    for (const role of roles) {
        const result = await Role.updateOne({ _id: role._id }, { $addToSet: { permissoes: GRANT } })
        if (!result.modifiedCount) continue
        updated += 1
        await recordAudit({
            ...(role.companyId ? { companyId: role.companyId } : {}),
            userId: AUDIT_USER,
            entidade: "Perfil",
            entidadeId: String(role._id),
            acao: "ATUALIZAR",
            antes: { permissoes: [] },
            depois: { permissoes: [GRANT] },
        })
    }

    await markers.updateOne({ _id: MARKER }, { $setOnInsert: { em: new Date() } }, { upsert: true })
    if (updated) logger.info({ updated }, "[migration] Permissão de ver os custos do WhatsApp concedida")
    return updated
}

export const whatsappCostsPermissionsMigration: Migration = {
    name: MARKER,
    async run() {
        try {
            await grantWhatsAppCostsPermissions()
        } catch (err) {
            logger.error({ err }, "[migration] Falha ao conceder a permissão de ver os custos do WhatsApp")
        }
    },
}
