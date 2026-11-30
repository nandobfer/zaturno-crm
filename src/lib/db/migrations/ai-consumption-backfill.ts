import mongoose from "mongoose"
import { AiUsageLog } from "@/lib/db/models/AiUsageLog"
import { consumptionKeyOf } from "@/lib/ai/usage"
import { logger } from "@/lib/logger"
import type { Migration } from "./index"

const BATCH = 500

interface UsageRow {
    _id: unknown
    feature: string
    companyId?: unknown
    provider: string
    model: string
    apiKeyId?: string | null
    inputTokens?: number | null
    outputTokens?: number | null
    totalTokens?: number | null
    costUsd?: number | null
    billing?: unknown
    tokenDetails?: unknown
    listCost?: unknown
    createdAt: Date
}

/** Linha do consumo da biblioteca (`ai_consumption_logs`) a partir de um registro do `ai_usage_logs`. */
export function consumptionFromUsage(row: UsageRow) {
    return {
        dedupKey: consumptionKeyOf(String(row._id)),
        provider: row.provider,
        origin: row.feature,
        subject: row.companyId ? String(row.companyId) : null,
        model: row.model,
        inputTokens: row.inputTokens ?? null,
        outputTokens: row.outputTokens ?? null,
        totalTokens: row.totalTokens ?? null,
        costUsd: row.costUsd ?? null,
        apiKeyId: row.apiKeyId ?? null,
        billing: row.billing ?? null,
        ...(row.tokenDetails ? { tokenDetails: row.tokenDetails } : {}),
        ...(row.listCost !== undefined && row.listCost !== null ? { listCost: row.listCost } : {}),
        createdAt: row.createdAt,
    }
}

/**
 * Histórico da aba Consumo dos provedores (ZC-75). A aba do módulo `/ia` lê `ai_consumption_logs`; o CRM gravava só o
 * `ai_usage_logs`. Copia as chamadas BEM-SUCEDIDAS dos provedores de texto (o JEV continua no `ai_usage_logs`, onde a
 * aba dele lê), com a mesma identidade que a gravação nova usa (`zaturno-usage:<id>`) e a data original — nada é
 * contado duas vezes, e a cópia é refeita sem duplicar a cada boot (`$setOnInsert`). O `ai_usage_logs` não muda.
 */
export async function backfillAiConsumption(): Promise<number> {
    const { iaModels } = await import("@nandobfer/integracoes/modules/integrations/ia/models/index")
    const target = iaModels().AiConsumption.collection
    let copied = 0
    let batch: ReturnType<typeof consumptionFromUsage>[] = []
    const flush = async () => {
        if (batch.length === 0) return
        const result = await target.bulkWrite(
            batch.map((doc) => ({ updateOne: { filter: { dedupKey: doc.dedupKey }, update: { $setOnInsert: doc }, upsert: true } })),
            { ordered: false },
        )
        copied += result.upsertedCount
        batch = []
    }
    const cursor = AiUsageLog.collection.find({ ok: true, provider: { $ne: "jev" } }).sort({ createdAt: 1 })
    for await (const row of cursor) {
        batch.push(consumptionFromUsage(row as unknown as UsageRow))
        if (batch.length >= BATCH) await flush()
    }
    await flush()
    if (copied > 0) logger.warn({ copied }, "[migration] consumo de IA do ai_usage_logs copiado para a aba Consumo dos provedores")
    return copied
}

const MARKER = "ai-consumption-backfill"

/**
 * Roda UMA vez (marcador em `schema_migrations`): depois dela, a gravação nova já vai para as duas coleções. Falha
 * não derruba o boot (só o histórico da aba Consumo fica para o próximo).
 */
export const aiConsumptionBackfillMigration: Migration = {
    name: MARKER,
    run: async () => {
        const db = mongoose.connection.db
        if (!db) return
        const markers = db.collection<{ _id: string; em: Date }>("schema_migrations")
        if (await markers.findOne({ _id: MARKER })) return
        try {
            await backfillAiConsumption()
            await markers.updateOne({ _id: MARKER }, { $setOnInsert: { em: new Date() } }, { upsert: true })
        } catch (err) {
            logger.error({ err }, "[migration] Falha ao copiar o consumo de IA para a aba Consumo dos provedores")
        }
    },
}
