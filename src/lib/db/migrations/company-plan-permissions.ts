import mongoose from "mongoose"
import { recordAudit } from "@/lib/audit/record"
import { Role } from "@/lib/db/models/Role"
import { logger } from "@/lib/logger"
import { WILDCARD } from "@/lib/permissions/catalog"
import type { Migration } from "./index"

/**
 * Meu plano (ZC-12): concede `company_plan.view` e `company_plan.manage` ao cargo Diretoria já gravado (decisão do
 * dono: Admin pelo coringa e Diretoria). Roda UMA vez (marcador em `schema_migrations`); só operações diretas no
 * modelo. Auditado.
 */

const MARKER = "company-plan-permissions"
const AUDIT_USER = "system-migration"
const KEYS = ["company_plan.view", "company_plan.manage"] as const
const ROLE_SLUG = "diretoria"

export async function grantCompanyPlanPermissions(): Promise<number> {
    const db = mongoose.connection.db
    if (!db) return 0
    const markers = db.collection<{ _id: string; em: Date }>("schema_migrations")
    if (await markers.findOne({ _id: MARKER })) return 0

    const roles = await Role.find({ slug: ROLE_SLUG, permissoes: { $ne: WILDCARD } })
        .select({ _id: 1, permissoes: 1 })
        .lean()
    let updated = 0
    for (const role of roles) {
        const current = new Set((role.permissoes ?? []).map(String))
        const missing = KEYS.filter((key) => !current.has(key))
        if (missing.length === 0) continue
        const result = await Role.updateOne({ _id: role._id }, { $addToSet: { permissoes: { $each: missing } } })
        if (!result.modifiedCount) continue
        updated += 1
        await recordAudit({ userId: AUDIT_USER, entidade: "Perfil", entidadeId: String(role._id), acao: "ATUALIZAR", antes: { permissoes: [] }, depois: { permissoes: missing } })
    }

    await markers.updateOne({ _id: MARKER }, { $setOnInsert: { em: new Date() } }, { upsert: true })
    if (updated) logger.info({ updated }, "[migration] Permissões do Meu plano concedidas à Diretoria")
    return updated
}

export const companyPlanPermissionsMigration: Migration = {
    name: MARKER,
    async run() {
        try {
            await grantCompanyPlanPermissions()
        } catch (err) {
            logger.error({ err }, "[migration] Falha ao conceder as permissões do Meu plano")
        }
    },
}
