import mongoose from "mongoose"
import { recordAudit } from "@/lib/audit/record"
import { Role } from "@/lib/db/models/Role"
import { logger } from "@/lib/logger"
import type { Migration } from "./index"

/**
 * Troca de filial do cliente (issue #4): concede `clients.branch.edit` aos cargos Diretoria e Gerente
 * que já existem (cargos novos recebem pelo `bootstrap-roles`; o Administrador tem o coringa; o Vendedor
 * não recebe). Roda UMA vez (marcador em `schema_migrations`): se o Admin tirar a chave depois, ela não
 * volta. Cada cargo alterado é auditado.
 */

const MARKER = "client-branch-permission"
const AUDIT_USER = "system-migration"
export const CLIENT_BRANCH_ROLE_SLUGS = ["diretoria", "gerente"] as const
const KEY = "clients.branch.edit"

export async function grantClientBranchPermission(): Promise<number> {
    const db = mongoose.connection.db
    if (!db) return 0
    const markers = db.collection<{ _id: string; em: Date }>("schema_migrations")
    if (await markers.findOne({ _id: MARKER })) return 0

    const roles = await Role.find({ slug: { $in: CLIENT_BRANCH_ROLE_SLUGS }, permissoes: { $ne: KEY } }).select({ _id: 1 }).lean()
    let updated = 0
    for (const role of roles) {
        const result = await Role.updateOne({ _id: role._id }, { $addToSet: { permissoes: KEY } })
        if (!result.modifiedCount) continue
        updated += 1
        await recordAudit({ userId: AUDIT_USER, entidade: "Perfil", entidadeId: String(role._id), acao: "ATUALIZAR", antes: { permissoes: [] }, depois: { permissoes: [KEY] } })
    }

    await markers.updateOne({ _id: MARKER }, { $setOnInsert: { em: new Date() } }, { upsert: true })
    if (updated) logger.info({ updated }, "[migration] Permissão de alterar a filial do cliente concedida")
    return updated
}

export const clientBranchPermissionMigration: Migration = {
    name: MARKER,
    async run() {
        try {
            await grantClientBranchPermission()
        } catch (err) {
            // Sem o marcador, o próximo boot tenta de novo.
            logger.error({ err }, "[migration] Falha ao conceder a permissão de alterar a filial do cliente")
        }
    },
}
