import mongoose from "mongoose"
import { recordAudit } from "@/lib/audit/record"
import { Role } from "@/lib/db/models/Role"
import { logger } from "@/lib/logger"
import { WILDCARD } from "@/lib/permissions/catalog"
import { withPermissionDependencies } from "@/lib/permissions/dependencies"
import type { Migration } from "./index"

/**
 * Visão Lista do Funil (GO-DEV-754, issue #68) em bancos que já têm perfis: liga "Mover etapa em
 * lote", "Marcar como perdido em lote" e "Exportar o funil" (com os requisitos `funnel.move` e
 * `funnel.mark_lost`) na Diretoria, no Gerente e no Supervisor. O Administrador já tem pelo
 * coringa; o Vendedor fica sem. Roda UMA vez (marcador em `schema_migrations`): o que o Admin
 * personalizar depois é preservado. Só operações diretas no model (o `dbConnect()` travaria aqui).
 */

const MARKER = "funnel-bulk-permissions"
const AUDIT_USER = "system-migration"
export const FUNNEL_BULK_KEYS = ["funnel.move_bulk", "funnel.mark_lost_bulk", "funnel.export"] as const
const GRANT_TO = ["diretoria", "gerente", "supervisor"]

export async function applyFunnelBulkPermissions(): Promise<{ perfisAtualizados: number } | null> {
    const db = mongoose.connection.db
    if (!db) return null
    const markers = db.collection<{ _id: string; em: Date }>("schema_migrations")
    if (await markers.findOne({ _id: MARKER })) return null
    // Sem perfis (o bootstrap ainda não rodou): tenta de novo no próximo boot.
    if ((await Role.estimatedDocumentCount()) === 0) return null

    const roles = await Role.find({ slug: { $in: GRANT_TO }, permissoes: { $ne: WILDCARD } })
        .select({ _id: 1, permissoes: 1 })
        .lean()
    let perfisAtualizados = 0
    for (const role of roles) {
        const atuais = (role.permissoes ?? []).map(String)
        const novas = withPermissionDependencies([...atuais, ...FUNNEL_BULK_KEYS]).filter((key) => !atuais.includes(key))
        if (!novas.length) continue
        const result = await Role.updateOne({ _id: role._id }, { $addToSet: { permissoes: { $each: novas } } })
        if (!result.modifiedCount) continue
        perfisAtualizados += 1
        await recordAudit({ userId: AUDIT_USER, entidade: "Perfil", entidadeId: String(role._id), acao: "ATUALIZAR", antes: { permissoes: [] }, depois: { permissoes: novas } })
    }
    await markers.updateOne({ _id: MARKER }, { $setOnInsert: { em: new Date() } }, { upsert: true })
    if (perfisAtualizados) logger.info({ perfisAtualizados }, "[migration] Ações em lote do funil: perfis ajustados")
    return { perfisAtualizados }
}

export const funnelBulkPermissionsMigration: Migration = {
    name: MARKER,
    async run() {
        try {
            await applyFunnelBulkPermissions()
        } catch (err) {
            // Sem o marcador, o próximo boot tenta de novo.
            logger.error({ err }, "[migration] Falha ao ligar as permissões de ações em lote do funil")
        }
    },
}
