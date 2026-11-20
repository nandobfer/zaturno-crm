import mongoose from "mongoose"
import { recordAudit } from "@/lib/audit/record"
import { Role } from "@/lib/db/models/Role"
import { logger } from "@/lib/logger"
import { WILDCARD } from "@/lib/permissions/catalog"
import type { Migration } from "./index"

/**
 * Públicos prontos das campanhas (#197): concede "Configurar públicos prontos" (`settings.audiences.edit`)
 * aos perfis que já existem e alteram os tipos de meta (`settings.goals.edit`) ou aprovam campanhas
 * (`campaigns.approve`) — Diretoria e Gerente nos perfis iniciais.
 * Roda UMA vez (marcador em `schema_migrations`); só operações diretas no modelo (sem serviços). Auditado.
 */

const MARKER = "audience-presets-permission"
const AUDIT_USER = "system-migration"
const KEY = "settings.audiences.edit"
const REQUIRES_ANY = ["settings.goals.edit", "campaigns.approve"]

export async function grantAudiencePresetsPermission(): Promise<number> {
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
        if (current.has(KEY) || !REQUIRES_ANY.some((key) => current.has(key))) continue
        const result = await Role.updateOne({ _id: role._id }, { $addToSet: { permissoes: KEY } })
        if (!result.modifiedCount) continue
        updated += 1
        await recordAudit({ userId: AUDIT_USER, entidade: "Perfil", entidadeId: String(role._id), acao: "ATUALIZAR", antes: { permissoes: [] }, depois: { permissoes: [KEY] } })
    }

    await markers.updateOne({ _id: MARKER }, { $setOnInsert: { em: new Date() } }, { upsert: true })
    if (updated) logger.info({ updated }, "[migration] Permissão dos públicos prontos concedida")
    return updated
}

export const audiencePresetsPermissionMigration: Migration = {
    name: MARKER,
    async run() {
        try {
            await grantAudiencePresetsPermission()
        } catch (err) {
            logger.error({ err }, "[migration] Falha ao conceder a permissão dos públicos prontos")
        }
    },
}
