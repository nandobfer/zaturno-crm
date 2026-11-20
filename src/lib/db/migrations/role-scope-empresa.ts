import mongoose from "mongoose"
import { recordAudit } from "@/lib/audit/record"
import { Role } from "@/lib/db/models/Role"
import { logger } from "@/lib/logger"
import { WILDCARD } from "@/lib/permissions/catalog"
import { ADMIN_ROLE_SLUG } from "@/lib/permissions/bootstrap-roles"
import { scopes } from "@/lib/permissions/scopes"
import type { Migration } from "./index"

/**
 * Escopo `empresa` (acesso à empresa). Sem ele o perfil acessa TODAS as empresas ativas, então
 * os perfis já salvos recebem o escopo UMA vez para manter o comportamento anterior (só
 * empresas vinculadas). Exceção: o Administrador (coringa), que passa a acessar todas.
 * Registrada em `schema_migrations` — se o Admin desmarcar depois, a migração não devolve.
 */

const MARKER = "role-scope-empresa"
export const ROLE_SCOPE_EMPRESA_AUDIT_USER = "system-migration"

export async function addCompanyScopeToRoles(): Promise<number> {
    const db = mongoose.connection.db
    if (!db) return 0
    const markers = db.collection<{ _id: string; em: Date }>("schema_migrations")
    if (await markers.findOne({ _id: MARKER })) return 0

    const roles = await Role.find({ slug: { $ne: ADMIN_ROLE_SLUG }, permissoes: { $ne: WILDCARD }, escopos: { $ne: "empresa" } })
        .select({ _id: 1, escopos: 1 })
        .lean()

    let updated = 0
    for (const role of roles) {
        const antes = [...(role.escopos ?? [])]
        const depois = scopes.sanitize([...antes, "empresa"])
        const result = await Role.updateOne({ _id: role._id }, { $set: { escopos: depois } })
        if (!result.modifiedCount) continue
        updated += 1
        await recordAudit({
            userId: ROLE_SCOPE_EMPRESA_AUDIT_USER,
            entidade: "Perfil",
            entidadeId: String(role._id),
            acao: "ATUALIZAR",
            antes: { escopos: antes },
            depois: { escopos: depois },
        })
    }

    await markers.updateOne({ _id: MARKER }, { $setOnInsert: { em: new Date() } }, { upsert: true })
    if (updated) logger.info({ updated }, "[migration] Escopo empresa aplicado aos perfis existentes")
    return updated
}

export const roleScopeEmpresaMigration: Migration = {
    name: MARKER,
    async run() {
        try {
            await addCompanyScopeToRoles()
        } catch (err) {
            // Sem o marcador, o próximo boot tenta de novo.
            logger.error({ err }, "[migration] Falha ao aplicar o escopo empresa aos perfis")
        }
    },
}
