import mongoose, { Types } from "mongoose"
import { runAfterResponse } from "@/lib/after-response"
import { AuditLog } from "@/lib/db/models/AuditLog"
import { Client } from "@/lib/db/models/Client"
import { logger } from "@/lib/logger"
import type { Migration } from "./index"

/**
 * Bolsão de clientes (issue #50): marca os clientes que JÁ estão sem vendedor com `bolsao`
 * (desde quando e por quê). O motivo sai da última auditoria que tirou o vendedor (`Cliente`/
 * `ATRIBUIR` com `vendedorId: null` → "Devolvido por {dono anterior}"); sem ela, "Nunca teve dono".
 * O "desde" é a data dessa auditoria ou, sem ela, a última alteração do cliente (aproximado).
 * Só operações diretas nos modelos e em lotes, DEPOIS da resposta (`runAfterResponse`): idempotente
 * por construção (só pega `vendedorId` e `bolsao` nulos); o marcador é gravado ao terminar.
 */

const MARKER = "client-bolsao"
const BATCH = 500

type Row = { _id: Types.ObjectId; companyId: Types.ObjectId; updatedAt?: Date | null; createdAt?: Date | null }
type ReleaseLog = { entidadeId: string; timestamp: Date; dadosAnteriores?: { vendedorId?: string | null } }

function markers() {
    return mongoose.connection.db?.collection<{ _id: string; em: Date }>("schema_migrations") ?? null
}

/** Marca do Bolsão de um cliente sem vendedor (pura: a última devolução auditada, se houver). */
export function backfillMark(client: Row, release: ReleaseLog | undefined) {
    const deUserId = release?.dadosAnteriores?.vendedorId
    if (release && deUserId && Types.ObjectId.isValid(deUserId)) {
        return { desde: release.timestamp, motivo: "devolvido", deUserId: new Types.ObjectId(deUserId) }
    }
    return { desde: client.updatedAt ?? client.createdAt ?? client._id.getTimestamp(), motivo: "nunca_teve_dono", deUserId: null }
}

export async function backfillClientBolsao(): Promise<number> {
    const store = markers()
    if (!store || (await store.findOne({ _id: MARKER }))) return 0
    let marked = 0
    let lastId: Types.ObjectId | null = null
    for (;;) {
        const batch = (await Client.find({ vendedorId: null, bolsao: null, ...(lastId ? { _id: { $gt: lastId } } : {}) })
            .select("_id companyId updatedAt createdAt")
            .sort({ _id: 1 })
            .limit(BATCH)
            .lean()) as unknown as Row[]
        if (batch.length === 0) break
        const logs = (await AuditLog.find({ entidade: "Cliente", acao: "ATRIBUIR", entidadeId: { $in: batch.map((row) => String(row._id)) }, "dadosNovos.vendedorId": null })
            .select("entidadeId timestamp dadosAnteriores")
            .sort({ timestamp: -1 })
            .lean()) as unknown as ReleaseLog[]
        const lastRelease = new Map<string, ReleaseLog>()
        for (const log of logs) if (!lastRelease.has(log.entidadeId)) lastRelease.set(log.entidadeId, log)
        const ops = batch.map((client) => ({
            updateOne: { filter: { _id: client._id, vendedorId: null, bolsao: null }, update: { $set: { bolsao: backfillMark(client, lastRelease.get(String(client._id))) } } },
        }))
        const result = await Client.bulkWrite(ops as never, { ordered: false })
        marked += result.modifiedCount ?? 0
        lastId = batch[batch.length - 1]!._id
    }
    await store.updateOne({ _id: MARKER }, { $setOnInsert: { em: new Date() } }, { upsert: true })
    if (marked) logger.info({ marked }, "[migration] Bolsão de clientes: clientes sem vendedor marcados")
    return marked
}

let scheduled = false

export const clientBolsaoMigration: Migration = {
    name: MARKER,
    async run() {
        if (scheduled) return
        scheduled = true
        runAfterResponse("client-bolsao-backfill", async () => {
            try {
                await backfillClientBolsao()
            } catch (err) {
                // Sem o marcador, o próximo boot tenta de novo.
                logger.error({ err }, "[migration] Falha ao marcar o Bolsão de clientes")
            } finally {
                scheduled = false
            }
        })
    },
}
