import mongoose from "mongoose"
import { SYSTEM_USER } from "@/lib/db/plugins/audit.plugin"
import { logger } from "@/lib/logger"
import { ALL_UFS, BASE_CONDITION } from "@/features/products/pricing"
import type { Migration } from "./index"

/**
 * Preço por UF com vigência (ADR 0004, fase 1): o `preco` único de cada produto vira a linha
 * "Todas as UFs" da condição base, vigente desde o cadastro, e o produto ganha a origem
 * (`api` quando foi criado pela API de entrada, senão `manual` — não há como distinguir a planilha
 * antiga). O campo `preco` sai do documento.
 *
 * Idempotente: só toca produtos que ainda têm `preco`.
 */
export async function migrateProductPrices(): Promise<number> {
    const collection = mongoose.connection.db?.collection("products")
    if (!collection) return 0
    const { modifiedCount } = await collection.updateMany({ preco: { $exists: true } }, [
        {
            $set: {
                precos: {
                    $ifNull: [
                        "$precos",
                        [
                            {
                                uf: ALL_UFS,
                                vigenteDesde: { $ifNull: ["$createdAt", new Date(0)] },
                                valores: { [BASE_CONDITION]: "$preco" },
                                importacaoId: null,
                            },
                        ],
                    ],
                },
                origem: {
                    $ifNull: [
                        "$origem",
                        {
                            tipo: { $cond: [{ $eq: ["$createdBy", SYSTEM_USER] }, "api", "manual"] },
                            em: { $ifNull: ["$createdAt", "$$NOW"] },
                        },
                    ],
                },
            },
        },
        { $unset: "preco" },
    ])
    if (modifiedCount) logger.info({ modifiedCount }, "[migration] Preços dos produtos migrados para precos[] (Todas as UFs)")
    return modifiedCount
}

export const productPricesByUfMigration: Migration = {
    name: "product-prices-by-uf",
    async run() {
        try {
            await migrateProductPrices()
        } catch (err) {
            logger.error({ err }, "[migration] Falha na migração de preços dos produtos")
        }
    },
}
