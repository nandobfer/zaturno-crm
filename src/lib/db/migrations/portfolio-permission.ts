import mongoose from "mongoose"
import { recordAudit } from "@/lib/audit/record"
import { Role } from "@/lib/db/models/Role"
import { logger } from "@/lib/logger"
import type { Migration } from "./index"

/**
 * Minha carteira (issue #49): concede "Ver a Minha carteira" (`clients.portfolio`) aos perfis já
 * salvos que veem clientes (`clients.view`); o Administrador tem o coringa e perfis novos recebem
 * pelo `bootstrap-roles`. Roda UMA vez (marcador em `schema_migrations`): se o Admin tirar a chave
 * depois, ela não volta. Cada perfil alterado é auditado.
 */

const MARKER = "portfolio-permission"
const AUDIT_USER = "system-migration"
const KEY = "clients.portfolio"

export async function grantPortfolioPermission(): Promise<number> {
    const db = mongoose.connection.db
    if (!db) return 0
    const markers = db.collection<{ _id: string; em: Date }>("schema_migrations")
    if (await markers.findOne({ _id: MARKER })) return 0

    const roles = await Role.find({ permissoes: "clients.view", $nor: [{ permissoes: KEY }, { permissoes: "*" }] })
        .select({ _id: 1 })
        .lean()
    let updated = 0
    for (const role of roles) {
        const result = await Role.updateOne({ _id: role._id }, { $addToSet: { permissoes: KEY } })
        if (!result.modifiedCount) continue
        updated += 1
        await recordAudit({ userId: AUDIT_USER, entidade: "Perfil", entidadeId: String(role._id), acao: "ATUALIZAR", antes: { permissoes: [] }, depois: { permissoes: [KEY] } })
    }

    await markers.updateOne({ _id: MARKER }, { $setOnInsert: { em: new Date() } }, { upsert: true })
    if (updated) logger.info({ updated }, "[migration] Permissão da Minha carteira concedida")
    return updated
}

export const portfolioPermissionMigration: Migration = {
    name: MARKER,
    async run() {
        try {
            await grantPortfolioPermission()
        } catch (err) {
            // Sem o marcador, o próximo boot tenta de novo.
            logger.error({ err }, "[migration] Falha ao conceder a permissão da Minha carteira")
        }
    },
}
