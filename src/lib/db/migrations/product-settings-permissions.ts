import mongoose from "mongoose"
import { recordAudit } from "@/lib/audit/record"
import { Role } from "@/lib/db/models/Role"
import { logger } from "@/lib/logger"
import { WILDCARD } from "@/lib/permissions/catalog"
import type { Migration } from "./index"

/**
 * Permissões novas dos produtos (issue #8), concedidas a quem já fazia o equivalente:
 * - fase 2: quem cadastra e edita produtos (`products.edit`) ganha `settings.products.view` e
 *   `settings.products.manage` (condições de pagamento e campos do produto);
 * - fase 4: quem importa a planilha de produtos (`products.import`) ganha `products.prices.import`.
 * Cada uma roda UMA vez (marcador em `schema_migrations`): se o Admin tirar a chave depois, ela não
 * volta. Cada perfil alterado é auditado.
 */

const AUDIT_USER = "system-migration"

async function grantOnce(marker: string, requires: string, keys: string[]): Promise<number> {
    const db = mongoose.connection.db
    if (!db) return 0
    const markers = db.collection<{ _id: string; em: Date }>("schema_migrations")
    if (await markers.findOne({ _id: marker })) return 0

    const roles = await Role.find({ permissoes: { $ne: WILDCARD, $eq: requires } })
        .select({ _id: 1, permissoes: 1 })
        .lean()
    let updated = 0
    for (const role of roles) {
        const current = new Set((role.permissoes ?? []).map(String))
        if (!current.has(requires)) continue
        const added = keys.filter((key) => !current.has(key))
        if (added.length === 0) continue
        const result = await Role.updateOne({ _id: role._id }, { $addToSet: { permissoes: { $each: added } } })
        if (!result.modifiedCount) continue
        updated += 1
        await recordAudit({
            userId: AUDIT_USER,
            entidade: "Perfil",
            entidadeId: String(role._id),
            acao: "ATUALIZAR",
            antes: { permissoes: [] },
            depois: { permissoes: added },
        })
    }

    await markers.updateOne({ _id: marker }, { $setOnInsert: { em: new Date() } }, { upsert: true })
    if (updated) logger.info({ updated, marker, keys }, "[migration] Permissões de produtos concedidas")
    return updated
}

export const grantProductSettingsPermissions = () => grantOnce("product-settings-permissions", "products.edit", ["settings.products.view", "settings.products.manage"])
export const grantPriceImportPermission = () => grantOnce("product-prices-import-permission", "products.import", ["products.prices.import"])

const migration = (name: string, grant: () => Promise<number>): Migration => ({
    name,
    async run() {
        try {
            await grant()
        } catch (err) {
            // Sem o marcador, o próximo boot tenta de novo.
            logger.error({ err, marker: name }, "[migration] Falha ao conceder as permissões de produtos")
        }
    },
})

export const productSettingsPermissionsMigration = migration("product-settings-permissions", grantProductSettingsPermissions)
export const priceImportPermissionMigration = migration("product-prices-import-permission", grantPriceImportPermission)
