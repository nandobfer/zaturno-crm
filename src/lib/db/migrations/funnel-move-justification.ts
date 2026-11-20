import mongoose from "mongoose"
import { recordAudit } from "@/lib/audit/record"
import { Role } from "@/lib/db/models/Role"
import { logger } from "@/lib/logger"
import { WILDCARD } from "@/lib/permissions/catalog"
import type { Migration } from "./index"

/**
 * Justificativa ao mover card manualmente (issue #6): concede `funnel.move_unjustified` (dispensa
 * a justificativa) aos perfis de gestão que já existem — quem move cards (`funnel.move`) e reabre
 * leads (`funnel.reopen`), como o Gerente. Vendedor continua justificando.
 * Roda UMA vez (marcador em `schema_migrations`): se o Admin tirar a chave depois, ela não volta.
 * Cada perfil alterado é auditado.
 */

const MARKER = "funnel-move-justification"
const AUDIT_USER = "system-migration"
const KEY = "funnel.move_unjustified"
export const MOVE_UNJUSTIFIED_REQUIRES = ["funnel.move", "funnel.reopen"] as const

export async function grantMoveUnjustifiedPermission(): Promise<number> {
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
        if (current.has(KEY) || !MOVE_UNJUSTIFIED_REQUIRES.every((key) => current.has(key))) continue
        const result = await Role.updateOne({ _id: role._id }, { $addToSet: { permissoes: KEY } })
        if (!result.modifiedCount) continue
        updated += 1
        await recordAudit({
            userId: AUDIT_USER,
            entidade: "Perfil",
            entidadeId: String(role._id),
            acao: "ATUALIZAR",
            antes: { permissoes: [] },
            depois: { permissoes: [KEY] },
        })
    }

    await markers.updateOne({ _id: MARKER }, { $setOnInsert: { em: new Date() } }, { upsert: true })
    if (updated) logger.info({ updated }, "[migration] Permissão de mover etapas sem justificativa concedida")
    return updated
}

export const funnelMoveJustificationMigration: Migration = {
    name: MARKER,
    async run() {
        try {
            await grantMoveUnjustifiedPermission()
        } catch (err) {
            // Sem o marcador, o próximo boot tenta de novo.
            logger.error({ err }, "[migration] Falha ao conceder a permissão de mover etapas sem justificativa")
        }
    },
}
