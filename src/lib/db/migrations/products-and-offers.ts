import mongoose from "mongoose"
import { recordAudit } from "@/lib/audit/record"
import { Role } from "@/lib/db/models/Role"
import { logger } from "@/lib/logger"
import type { Migration } from "./index"

/**
 * Produtos e ofertas (v0.24): a oferta deixou de guardar itens soltos (`codigoExterno` + itens
 * com código/descrição/preço) e passou a referenciar produtos (`codigo` + `itens.productId`).
 *
 * 1. Perfis com `offers.view` ganham `products.view` (antes os itens apareciam dentro da oferta;
 *    sem isso, quem via ofertas deixaria de ver os produtos). Cada perfil alterado é auditado.
 * 2. Ofertas no formato antigo (com `codigoExterno`) são removidas — não havia dados reais — e o
 *    índice único antigo `companyId_1_codigoExterno_1` sai (senão ofertas novas colidiriam em null).
 *
 * Idempotente: sem perfis a ajustar nem ofertas antigas, nada muda.
 */

const AUDIT_USER = "system-migration"
const LEGACY_INDEX = "companyId_1_codigoExterno_1"

export async function grantProductsView(): Promise<number> {
    const roles = await Role.find({
        permissoes: "offers.view",
        $nor: [{ permissoes: "products.view" }, { permissoes: "*" }],
    })
        .select({ _id: 1, permissoes: 1 })
        .lean()
    let updated = 0
    for (const role of roles) {
        const result = await Role.updateOne({ _id: role._id }, { $addToSet: { permissoes: "products.view" } })
        if (!result.modifiedCount) continue
        updated += 1
        await recordAudit({
            userId: AUDIT_USER,
            entidade: "Perfil",
            entidadeId: String(role._id),
            acao: "ATUALIZAR",
            antes: { permissoes: [] },
            depois: { permissoes: ["products.view"] },
        })
    }
    if (updated) logger.info({ updated }, "[migration] products.view concedida aos perfis com offers.view")
    return updated
}

export async function removeLegacyOffers(): Promise<number> {
    const collection = mongoose.connection.db?.collection("offers")
    if (!collection) return 0
    const { deletedCount } = await collection.deleteMany({
        codigoExterno: { $exists: true },
    })
    const indexes = await collection.indexes().catch(() => [])
    if (indexes.some((index) => index.name === LEGACY_INDEX)) await collection.dropIndex(LEGACY_INDEX)
    if (deletedCount) logger.warn({ deletedCount }, "[migration] Ofertas no formato antigo removidas")
    return deletedCount
}

export const productsAndOffersMigration: Migration = {
    name: "products-and-offers",
    async run() {
        try {
            await grantProductsView()
            await removeLegacyOffers()
        } catch (err) {
            logger.error({ err }, "[migration] Falha na migração de produtos e ofertas")
        }
    },
}
