import mongoose from "mongoose"
import { recordAudit } from "@/lib/audit/record"
import { Role } from "@/lib/db/models/Role"
import { logger } from "@/lib/logger"
import { WILDCARD } from "@/lib/permissions/catalog"
import type { Migration } from "./index"

/**
 * Metas das campanhas (issue #5): concede as chaves de Configurações › Metas aos perfis que já existem.
 * - `settings.goals.view` a quem vê as configurações dos dashboards;
 * - `settings.goals.edit` a quem altera as configurações dos dashboards.
 * Roda UMA vez (marcador em `schema_migrations`); só operações diretas no modelo (sem serviços). Auditado.
 */

const MARKER = "goal-types-permissions"
const AUDIT_USER = "system-migration"

export const GOAL_TYPES_GRANTS: ReadonlyArray<{ requires: string[]; keys: string[] }> = [
    { requires: ["settings.dashboards.view"], keys: ["settings.goals.view"] },
    { requires: ["settings.dashboards.edit"], keys: ["settings.goals.edit"] },
]

export async function grantGoalTypesPermissions(): Promise<number> {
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
        const added = GOAL_TYPES_GRANTS.filter((grant) => grant.requires.every((key) => current.has(key)))
            .flatMap((grant) => grant.keys)
            .filter((key) => !current.has(key))
        if (added.length === 0) continue
        const result = await Role.updateOne({ _id: role._id }, { $addToSet: { permissoes: { $each: added } } })
        if (!result.modifiedCount) continue
        updated += 1
        await recordAudit({ userId: AUDIT_USER, entidade: "Perfil", entidadeId: String(role._id), acao: "ATUALIZAR", antes: { permissoes: [] }, depois: { permissoes: added } })
    }

    await markers.updateOne({ _id: MARKER }, { $setOnInsert: { em: new Date() } }, { upsert: true })
    if (updated) logger.info({ updated }, "[migration] Permissões das metas de campanha concedidas")
    return updated
}

export const goalTypesPermissionsMigration: Migration = {
    name: MARKER,
    async run() {
        try {
            await grantGoalTypesPermissions()
        } catch (err) {
            logger.error({ err }, "[migration] Falha ao conceder as permissões das metas de campanha")
        }
    },
}
