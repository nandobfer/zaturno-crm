import mongoose from "mongoose"
import { recordAudit } from "@/lib/audit/record"
import { Role } from "@/lib/db/models/Role"
import { RoleHierarchy } from "@/lib/db/models/RoleHierarchy"
import { logger } from "@/lib/logger"
import { WILDCARD } from "@/lib/permissions/catalog"
import { getBootstrapRole, getBootstrapRolePermissions } from "@/lib/permissions/bootstrap-roles"
import type { Migration } from "./index"

/**
 * Atribuir e transferir conversas (GO-DEV-710) em bancos que já têm cargos:
 * - cria o perfil Supervisor (se não existir um com o slug `supervisor`), logo abaixo do Gerente
 *   na hierarquia (ou acima do Vendedor; sem nenhum dos dois, no fim);
 * - concede `conversations.assign` ao Gerente e à Diretoria, se existirem.
 * Roda UMA vez (marcador em `schema_migrations`): o que o Admin personalizar depois é preservado.
 * Cada perfil criado ou alterado é auditado.
 */

const MARKER = "conversation-assign-permissions"
const AUDIT_USER = "system-migration"
const SUPERVISOR = "supervisor"
const ASSIGN_KEY = "conversations.assign"
const GRANT_TO = ["gerente", "diretoria"]

/** Posição do Supervisor: depois do Gerente; senão antes do Vendedor; senão no fim. */
export function insertSupervisor(ordem: string[], ids: { gerente: string | null; vendedor: string | null }, supervisorId: string): string[] {
    if (ordem.includes(supervisorId)) return ordem
    const next = [...ordem]
    const afterGerente = ids.gerente ? next.indexOf(ids.gerente) : -1
    if (afterGerente >= 0) {
        next.splice(afterGerente + 1, 0, supervisorId)
        return next
    }
    const beforeVendedor = ids.vendedor ? next.indexOf(ids.vendedor) : -1
    if (beforeVendedor >= 0) {
        next.splice(beforeVendedor, 0, supervisorId)
        return next
    }
    return [...next, supervisorId]
}

async function createSupervisor(): Promise<boolean> {
    if (await Role.exists({ slug: SUPERVISOR })) return false
    const def = getBootstrapRole(SUPERVISOR)
    if (!def) return false
    const permissoes = getBootstrapRolePermissions(SUPERVISOR)
    const created = await Role.create({ slug: def.slug, nome: def.nome, descricao: def.descricao, cor: def.cor, escopos: [...def.escopos], permissoes, ativo: true })
    const supervisorId = String(created._id)
    const [gerente, vendedor, hierarchy] = await Promise.all([
        Role.findOne({ slug: "gerente" }).select("_id").lean(),
        Role.findOne({ slug: "vendedor" }).select("_id").lean(),
        RoleHierarchy.findOne({}).lean(),
    ])
    const ordem = insertSupervisor((hierarchy?.ordem ?? []).map(String), { gerente: gerente ? String(gerente._id) : null, vendedor: vendedor ? String(vendedor._id) : null }, supervisorId)
    await RoleHierarchy.findOneAndUpdate({}, { $set: { ordem: ordem.map((id) => new mongoose.Types.ObjectId(id)) } }, { upsert: true })
    await recordAudit({ userId: AUDIT_USER, entidade: "Perfil", entidadeId: supervisorId, acao: "CRIAR", depois: { slug: def.slug, nome: def.nome, escopos: [...def.escopos], permissoes } })
    return true
}

async function grantAssign(): Promise<number> {
    const roles = await Role.find({ slug: { $in: GRANT_TO }, permissoes: { $ne: WILDCARD } })
        .select({ _id: 1, permissoes: 1 })
        .lean()
    let updated = 0
    for (const role of roles) {
        if ((role.permissoes ?? []).map(String).includes(ASSIGN_KEY)) continue
        const result = await Role.updateOne({ _id: role._id }, { $addToSet: { permissoes: ASSIGN_KEY } })
        if (!result.modifiedCount) continue
        updated += 1
        await recordAudit({ userId: AUDIT_USER, entidade: "Perfil", entidadeId: String(role._id), acao: "ATUALIZAR", antes: { permissoes: [] }, depois: { permissoes: [ASSIGN_KEY] } })
    }
    return updated
}

export async function applyConversationAssignPermissions(): Promise<{ supervisorCriado: boolean; perfisAtualizados: number } | null> {
    const db = mongoose.connection.db
    if (!db) return null
    const markers = db.collection<{ _id: string; em: Date }>("schema_migrations")
    if (await markers.findOne({ _id: MARKER })) return null
    // Sem cargos (o bootstrap ainda não rodou): tenta de novo no próximo boot. Num banco novo, o
    // bootstrap já cria o Supervisor e as permissões, e esta migração só confere e marca.
    if ((await Role.estimatedDocumentCount()) === 0) return null

    const supervisorCriado = await createSupervisor()
    const perfisAtualizados = await grantAssign()
    await markers.updateOne({ _id: MARKER }, { $setOnInsert: { em: new Date() } }, { upsert: true })
    if (supervisorCriado || perfisAtualizados) logger.info({ supervisorCriado, perfisAtualizados }, "[migration] Atribuir e transferir conversas: perfis ajustados")
    return { supervisorCriado, perfisAtualizados }
}

export const conversationAssignPermissionsMigration: Migration = {
    name: MARKER,
    async run() {
        try {
            await applyConversationAssignPermissions()
        } catch (err) {
            // Sem o marcador, o próximo boot tenta de novo.
            logger.error({ err }, "[migration] Falha ao ajustar os perfis para atribuir e transferir conversas")
        }
    },
}
