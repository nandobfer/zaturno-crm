import mongoose from "mongoose"
import { recordAudit } from "@/lib/audit/record"
import { runAfterResponse } from "@/lib/after-response"
import { Role } from "@/lib/db/models/Role"
import { logger } from "@/lib/logger"
import type { Migration } from "./index"

/**
 * Agente Garimpeiro (issue #45), em duas partes:
 * 1. Concede UMA vez "Ver oportunidades" a Diretoria, Gerente e Vendedor e "Ver resultado das
 *    indicações" a Diretoria e Gerente já salvos (marcador `garimpeiro:grants`; se o Admin tirar, não
 *    volta). Cada perfil alterado é auditado.
 * 2. As cotações aceitas viram compras guardadas
 *    (`client_purchases`, origem `crm`). Roda DEPOIS da resposta (`runAfterResponse`), porque usa
 *    serviços com `dbConnect()` — dentro das migrações, travaria. Idempotente (uma compra por item).
 */

const GRANTS_MARKER = "garimpeiro:grants"
const PURCHASES_MARKER = "garimpeiro:compras-crm"
const AUDIT_USER = "system-migration"

const GRANTS: Record<string, readonly string[]> = {
    diretoria: ["garimpeiro.opportunities", "garimpeiro.results"],
    gerente: ["garimpeiro.opportunities", "garimpeiro.results"],
    vendedor: ["garimpeiro.opportunities"],
}

const markers = () => mongoose.connection.db?.collection<{ _id: string; em: Date }>("schema_migrations") ?? null

export async function grantGarimpeiroPermissions(): Promise<number> {
    const store = markers()
    if (!store || (await store.findOne({ _id: GRANTS_MARKER }))) return 0
    const roles = await Role.find({ slug: { $in: Object.keys(GRANTS) }, permissoes: { $ne: "*" } }).select({ _id: 1, slug: 1, permissoes: 1 }).lean()
    let updated = 0
    for (const role of roles) {
        const keys = (GRANTS[String(role.slug)] ?? []).filter((key) => !(role.permissoes ?? []).map(String).includes(key))
        if (!keys.length) continue
        const result = await Role.updateOne({ _id: role._id }, { $addToSet: { permissoes: { $each: keys } } })
        if (!result.modifiedCount) continue
        updated += 1
        await recordAudit({ userId: AUDIT_USER, entidade: "Perfil", entidadeId: String(role._id), acao: "ATUALIZAR", antes: { permissoes: [] }, depois: { permissoes: keys } })
    }
    await store.updateOne({ _id: GRANTS_MARKER }, { $setOnInsert: { em: new Date() } }, { upsert: true })
    if (updated) logger.info({ updated }, "[migration] Permissões do Agente Garimpeiro concedidas")
    return updated
}

/** Cotações aceitas → compras guardadas. */
export async function backfillConversionPurchases(): Promise<number> {
    const store = markers()
    if (!store || (await store.findOne({ _id: PURCHASES_MARKER }))) return 0
    const { Quote } = await import("@/lib/db/models/Quote")
    const { recordConversionPurchases } = await import("@/features/garimpeiro/services/purchase-store-service")
    let total = 0
    let lastId: mongoose.Types.ObjectId | null = null
    for (;;) {
        const batch = (await Quote.find({ status: "aceita", ...(lastId ? { _id: { $gt: lastId } } : {}) })
            .sort({ _id: 1 })
            .limit(200)
            .select("_id companyId leadId clientId aceitaEm updatedAt")
            .lean()) as Array<{ _id: mongoose.Types.ObjectId; companyId: mongoose.Types.ObjectId; leadId: mongoose.Types.ObjectId; clientId?: mongoose.Types.ObjectId | null; aceitaEm?: Date | null; updatedAt?: Date }>
        if (batch.length === 0) break
        for (const quote of batch) {
            await recordConversionPurchases(String(quote.companyId), { leadId: quote.leadId, clientId: quote.clientId, quoteId: quote._id, at: quote.aceitaEm ?? quote.updatedAt ?? new Date() })
            total += 1
        }
        lastId = batch[batch.length - 1]!._id
    }
    await store.updateOne({ _id: PURCHASES_MARKER }, { $setOnInsert: { em: new Date() } }, { upsert: true })
    if (total) logger.info({ cotacoes: total }, "[migration] Compras das cotações aceitas guardadas")
    return total
}

let backfillScheduled = false

export const garimpeiroMigration: Migration = {
    name: "garimpeiro",
    async run() {
        try {
            await grantGarimpeiroPermissions()
        } catch (err) {
            logger.error({ err }, "[migration] Falha ao conceder as permissões do Agente Garimpeiro")
        }
        if (backfillScheduled) return
        backfillScheduled = true
        runAfterResponse("garimpeiro-compras-crm", async () => {
            try {
                await backfillConversionPurchases()
            } finally {
                backfillScheduled = false
            }
        })
    },
}
