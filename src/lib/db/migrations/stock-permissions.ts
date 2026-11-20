import mongoose from "mongoose"
import { recordAudit } from "@/lib/audit/record"
import { Role } from "@/lib/db/models/Role"
import { logger } from "@/lib/logger"
import type { Migration } from "./index"

/**
 * Estoque por filial (issue #116): duas folhas novas no catálogo. Os perfis já salvos ganham, uma vez:
 *
 * - `stock.view`: os perfis de fábrica Vendedor, Supervisor, Gerente e Diretoria;
 * - `stock.import`: quem já importa a planilha de produtos (`products.import`).
 *
 * O coringa `*` já cobre tudo. Cada perfil alterado é auditado. Roda UMA vez (marcador em
 * `schema_migrations`): se o administrador retirar a permissão depois, o próximo boot não a devolve.
 */

const AUDIT_USER = "system-migration"
const MARKER = "stock-permissions"

type Grant = { grant: string } & ({ requires: readonly string[] } | { slug: string })

export const STOCK_GRANTS: readonly Grant[] = [
    { slug: "vendedor", grant: "stock.view" },
    { slug: "supervisor", grant: "stock.view" },
    { slug: "gerente", grant: "stock.view" },
    { slug: "diretoria", grant: "stock.view" },
    { requires: ["products.import"], grant: "stock.import" },
]

export async function grantStockPermissions(): Promise<number> {
    const db = mongoose.connection.db
    if (!db) return 0
    const markers = db.collection<{ _id: string; em: Date }>("schema_migrations")
    if (await markers.findOne({ _id: MARKER })) return 0
    let updated = 0
    for (const item of STOCK_GRANTS) {
        const target = "slug" in item ? { slug: item.slug } : { $and: item.requires.map((key) => ({ permissoes: key })) }
        const roles = await Role.find({ ...target, $nor: [{ permissoes: item.grant }, { permissoes: "*" }] })
            .select({ _id: 1 })
            .lean()
        for (const role of roles) {
            const result = await Role.updateOne({ _id: role._id }, { $addToSet: { permissoes: item.grant } })
            if (!result.modifiedCount) continue
            updated += 1
            await recordAudit({ userId: AUDIT_USER, entidade: "Perfil", entidadeId: String(role._id), acao: "ATUALIZAR", antes: { permissoes: [] }, depois: { permissoes: [item.grant] } })
        }
    }
    await markers.updateOne({ _id: MARKER }, { $setOnInsert: { em: new Date() } }, { upsert: true })
    if (updated) logger.info({ updated }, "[migration] Permissões do estoque concedidas aos perfis")
    return updated
}

export const stockPermissionsMigration: Migration = {
    name: MARKER,
    async run() {
        try {
            await grantStockPermissions()
        } catch (err) {
            logger.error({ err }, "[migration] Falha ao conceder as permissões do estoque")
        }
    },
}
