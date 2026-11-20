import mongoose from "mongoose"
import { recordAudit } from "@/lib/audit/record"
import { runAfterResponse } from "@/lib/after-response"
import { Conversation, type IConversation } from "@/lib/db/models/Conversation"
import { Role } from "@/lib/db/models/Role"
import { logger, loggerFor } from "@/lib/logger"
import { WILDCARD } from "@/lib/permissions/catalog"
import type { Migration } from "./index"

/**
 * Bolsão (GO-DEV-708), em duas partes:
 * 1. `conversations.bolsao` entra UMA vez nos perfis que já veem conversas (`conversations.view`),
 *    com auditoria por perfil (marcador `bolsao:grants`; se o Admin tirar depois, não volta).
 * 2. Conversas que já estão sem responsável passam pela regra da carteira (vendedor elegível ou
 *    Bolsão), por empresa e em lotes. Roda DEPOIS da resposta (`runAfterResponse`): a regra usa
 *    `dbConnect()`, que aguarda as migrações — dentro delas, travaria. Idempotente por construção
 *    (só pega `responsavelId` e `bolsaoDesde` nulos); o marcador `bolsao:conversas` só é gravado ao
 *    terminar, então uma execução interrompida continua no próximo boot.
 */

const GRANTS_MARKER = "bolsao:grants"
const CONVERSATIONS_MARKER = "bolsao:conversas"
const AUDIT_USER = "system-migration"
const BATCH = 200

function markers() {
    return mongoose.connection.db?.collection<{ _id: string; em: Date }>("schema_migrations") ?? null
}

export async function grantBolsaoPermission(): Promise<number> {
    const store = markers()
    if (!store || (await store.findOne({ _id: GRANTS_MARKER }))) return 0
    const roles = await Role.find({ permissoes: { $ne: WILDCARD } }).select({ _id: 1, permissoes: 1 }).lean()
    let updated = 0
    for (const role of roles) {
        const current = new Set((role.permissoes ?? []).map(String))
        if (!current.has("conversations.view") || current.has("conversations.bolsao")) continue
        const result = await Role.updateOne({ _id: role._id }, { $addToSet: { permissoes: "conversations.bolsao" } })
        if (!result.modifiedCount) continue
        updated += 1
        await recordAudit({ userId: AUDIT_USER, entidade: "Perfil", entidadeId: String(role._id), acao: "ATUALIZAR", antes: { permissoes: [] }, depois: { permissoes: ["conversations.bolsao"] } })
    }
    await store.updateOne({ _id: GRANTS_MARKER }, { $setOnInsert: { em: new Date() } }, { upsert: true })
    if (updated) logger.info({ updated }, "[migration] Permissão do Bolsão concedida")
    return updated
}

/** Aplica a regra da carteira às conversas sem responsável ainda não avaliadas. */
export async function backfillBolsao(): Promise<Record<string, { atribuida: number; bolsao: number }>> {
    const store = markers()
    if (!store || (await store.findOne({ _id: CONVERSATIONS_MARKER }))) return {}
    // Import tardio: a regra usa serviços de features (evita ciclo com os modelos no boot).
    const { evaluateConversationOwner } = await import("@/features/conversations/services/conversation-assignment")
    const { getPurchaseRules } = await import("@/features/clients/services/purchase-status-service")
    const rules = new Map<string, Awaited<ReturnType<typeof getPurchaseRules>>>()
    const totals: Record<string, { atribuida: number; bolsao: number }> = {}
    let lastId: mongoose.Types.ObjectId | null = null
    for (;;) {
        const batch = (await Conversation.find({ responsavelId: null, bolsaoDesde: null, ...(lastId ? { _id: { $gt: lastId } } : {}) })
            .sort({ _id: 1 })
            .limit(BATCH)
            .lean()) as IConversation[]
        if (batch.length === 0) break
        for (const conversation of batch) {
            const companyId = String(conversation.companyId)
            if (!rules.has(companyId)) rules.set(companyId, await getPurchaseRules(companyId))
            const outcome = await evaluateConversationOwner(conversation, { origem: "migracao", rules: rules.get(companyId) })
            const total = (totals[companyId] ??= { atribuida: 0, bolsao: 0 })
            if (outcome === "atribuida") total.atribuida += 1
            if (outcome === "bolsao") total.bolsao += 1
        }
        lastId = batch[batch.length - 1]!._id
    }
    for (const [companyId, total] of Object.entries(totals)) loggerFor({ companyId }).info(total, "[migration] Bolsão: conversas sem responsável avaliadas")
    await store.updateOne({ _id: CONVERSATIONS_MARKER }, { $setOnInsert: { em: new Date() } }, { upsert: true })
    return totals
}

let backfillScheduled = false

export const bolsaoMigration: Migration = {
    name: "bolsao",
    async run() {
        try {
            await grantBolsaoPermission()
        } catch (err) {
            // Sem o marcador, o próximo boot tenta de novo.
            logger.error({ err }, "[migration] Falha ao conceder a permissão do Bolsão")
        }
        if (backfillScheduled) return
        backfillScheduled = true
        runAfterResponse("bolsao-backfill", async () => {
            try {
                await backfillBolsao()
            } finally {
                backfillScheduled = false
            }
        })
    },
}
