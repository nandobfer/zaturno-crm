import mongoose from "mongoose"
import { recordAudit } from "@/lib/audit/record"
import { Role } from "@/lib/db/models/Role"
import { logger } from "@/lib/logger"
import { WILDCARD } from "@/lib/permissions/catalog"
import type { Migration } from "./index"

/**
 * Perfis da empresa (ZC-26, decisão P5 do dono): quem já cuida dos usuários da empresa passa a cuidar dos perfis
 * dela — `company.users.view` → `company.roles.view` e `company.users.edit` → `company.roles.edit`. Vale para os
 * perfis já gravados (globais e da empresa). Roda UMA vez (marcador em `schema_migrations`), com `$addToSet`
 * (reexecutar não duplica nem apaga) e auditoria `Perfil`.
 */

const MARKER = "company-roles-permissions"
const AUDIT_USER = "system-migration"

export const COMPANY_ROLES_GRANTS = [
    { requires: "company.users.view", grant: "company.roles.view" },
    { requires: "company.users.edit", grant: "company.roles.edit" },
] as const

export async function grantCompanyRolesPermissions(): Promise<number> {
    const db = mongoose.connection.db
    if (!db) return 0
    const markers = db.collection<{ _id: string; em: Date }>("schema_migrations")
    if (await markers.findOne({ _id: MARKER })) return 0

    const roles = await Role.find({ permissoes: { $in: COMPANY_ROLES_GRANTS.map((item) => item.requires), $ne: WILDCARD } })
        .select({ _id: 1, permissoes: 1, companyId: 1 })
        .lean()
    let updated = 0
    for (const role of roles) {
        const current = new Set((role.permissoes ?? []).map(String))
        const missing = COMPANY_ROLES_GRANTS.filter((item) => current.has(item.requires) && !current.has(item.grant)).map((item) => item.grant)
        if (missing.length === 0) continue
        const result = await Role.updateOne({ _id: role._id }, { $addToSet: { permissoes: { $each: missing } } })
        if (!result.modifiedCount) continue
        updated += 1
        await recordAudit({
            ...(role.companyId ? { companyId: role.companyId } : {}),
            userId: AUDIT_USER,
            entidade: "Perfil",
            entidadeId: String(role._id),
            acao: "ATUALIZAR",
            antes: { permissoes: [] },
            depois: { permissoes: missing },
        })
    }

    await markers.updateOne({ _id: MARKER }, { $setOnInsert: { em: new Date() } }, { upsert: true })
    if (updated) logger.info({ updated }, "[migration] Permissões dos perfis da empresa concedidas")
    return updated
}

export const companyRolesPermissionsMigration: Migration = {
    name: MARKER,
    async run() {
        try {
            await grantCompanyRolesPermissions()
        } catch (err) {
            logger.error({ err }, "[migration] Falha ao conceder as permissões dos perfis da empresa")
        }
    },
}
