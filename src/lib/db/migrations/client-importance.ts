import mongoose from "mongoose"
import { recordAudit } from "@/lib/audit/record"
import { runAfterResponse } from "@/lib/after-response"
import { Role } from "@/lib/db/models/Role"
import { logger } from "@/lib/logger"
import { WILDCARD } from "@/lib/permissions/catalog"
import type { Migration } from "./index"

/**
 * Importância do cliente (issue #87), em duas partes:
 * 1. "Alterar a Importância do cliente" (`settings.portfolio.importance`) entra UMA vez nos perfis que já
 *    editam a aba Carteira (`settings.portfolio.edit`), com auditoria por perfil (marcador
 *    `client-importance:grants`; se o Admin tirar depois, não volta).
 * 2. Primeiro cálculo da Importância de todas as empresas, DEPOIS da resposta (`runAfterResponse`): o
 *    cálculo usa `dbConnect()`, que aguarda as migrações — dentro delas, travaria. O marcador
 *    `client-importance:calculo` só é gravado ao terminar.
 */

const GRANTS_MARKER = "client-importance:grants"
const CALC_MARKER = "client-importance:calculo"
const AUDIT_USER = "system-migration"

function markers() {
    return mongoose.connection.db?.collection<{ _id: string; em: Date }>("schema_migrations") ?? null
}

/** O perfil ganha a chave? (função pura, testada) */
export function clientImportanceGrants(permissoes: readonly string[]): string[] {
    const current = new Set(permissoes)
    if (current.has(WILDCARD) || current.has("settings.portfolio.importance")) return []
    return current.has("settings.portfolio.edit") ? ["settings.portfolio.importance"] : []
}

export async function grantClientImportancePermission(): Promise<number> {
    const store = markers()
    if (!store || (await store.findOne({ _id: GRANTS_MARKER }))) return 0
    const roles = await Role.find({}).select({ _id: 1, permissoes: 1 }).lean()
    let updated = 0
    for (const role of roles) {
        const grants = clientImportanceGrants((role.permissoes ?? []).map(String))
        if (!grants.length) continue
        const result = await Role.updateOne({ _id: role._id }, { $addToSet: { permissoes: { $each: grants } } })
        if (!result.modifiedCount) continue
        updated += 1
        await recordAudit({ userId: AUDIT_USER, entidade: "Perfil", entidadeId: String(role._id), acao: "ATUALIZAR", antes: { permissoes: [] }, depois: { permissoes: grants } })
    }
    await store.updateOne({ _id: GRANTS_MARKER }, { $setOnInsert: { em: new Date() } }, { upsert: true })
    if (updated) logger.info({ updated }, "[migration] Permissão da Importância do cliente concedida")
    return updated
}

let calculationScheduled = false

export const clientImportanceMigration: Migration = {
    name: "client-importance",
    async run() {
        try {
            await grantClientImportancePermission()
        } catch (err) {
            // Sem o marcador, o próximo boot tenta de novo.
            logger.error({ err }, "[migration] Falha ao conceder a permissão da Importância do cliente")
        }
        const store = markers()
        if (calculationScheduled || !store || (await store.findOne({ _id: CALC_MARKER }))) return
        calculationScheduled = true
        runAfterResponse("client-importance-backfill", async () => {
            try {
                // Import tardio: o cálculo usa serviços de features (evita ciclo com os modelos no boot).
                const { recalculateAllCompanies } = await import("@/features/client-importance/services/importance-service")
                await recalculateAllCompanies()
                await store.updateOne({ _id: CALC_MARKER }, { $setOnInsert: { em: new Date() } }, { upsert: true })
            } finally {
                calculationScheduled = false
            }
        })
    },
}
