import { engramindCodeOf } from "@engramind/client/server"
import { dbConnect } from "@/lib/db"
import { loggerFor } from "@/lib/logger"
import { recordAudit } from "@/lib/audit/record"
import { CONTACT_MEMORY_LIMIT, ORIGIN_AGENT, parseMemoryChannel } from "../constants"
import { activeKeyExists, agentClient, archiveChannelMemory, channelLabel, getChannelMemory, makeRoomInChannel, type MemoryOrigin } from "./memories"
import { withChannel } from "./channels"
import { isEngramindUnavailable } from "./errors"
import { ENGRAMIND_STATE_ID, EngramindState, PendingWrite, type IPendingWrite, type PendingOp } from "./models"
import { engramindLog, messageOf, publishEngramind } from "./shared"

export type { IPendingWrite, PendingOp }

/**
 * Fila temporária das gravações das ferramentas do Agente Vendedor que o Engramind não aceitou por estar
 * fora do ar (ou sem token) — `engramind_pending_writes` (ZC-2). NÃO é fonte: nada lê esta fila para o
 * prompt nem para as telas; a entrada é apagada assim que chega. Uma entrada por canal + chave (criação:
 * a `key` da memória; edição/arquivamento: o id da memória) — a gravação mais nova substitui a pendente.
 * Entregue pela rotina `engramind-entregar-pendencias` (a cada minuto, Docker e Vercel).
 */

export const pendingWriteId = (channel: string, target: string) => `${channel}:${target}`

export interface EnqueueInput {
    companyId: string
    contactId: string | null
    channel: string
    op: PendingOp
    target: string
    body?: Record<string, unknown>
}

/** Enfileira (a mais nova substitui a pendente do mesmo canal + chave). Log `warn`, sem o texto. */
export async function enqueuePendingWrite(input: EnqueueInput, error: unknown): Promise<void> {
    await dbConnect()
    const id = pendingWriteId(input.channel, input.target)
    await PendingWrite.updateOne(
        { _id: id },
        {
            $set: { companyId: input.companyId, contactId: input.contactId, channel: input.channel, op: input.op, target: input.target, body: input.body ?? {}, lastError: messageOf(error).slice(0, 500), failed: false },
            $setOnInsert: { attempts: 0 },
        },
        { upsert: true },
    )
    loggerFor({ companyId: input.companyId }).warn({ channel: input.channel, op: input.op, target: input.target, err: messageOf(error) }, "[engramind] gravação da memória foi para a fila de pendências")
    await publishEngramind({ type: "pending.updated" })
}

/** Pendência de uma criação (id `pendente:<key>`): atualiza o texto da criação ainda não entregue. */
export async function updatePendingCreation(channel: string, key: string, text: string, origin: MemoryOrigin): Promise<boolean> {
    await dbConnect()
    const result = await PendingWrite.updateOne({ _id: pendingWriteId(channel, key), op: "upsert" }, { $set: { "body.text": text, "body.origin": origin } })
    return result.matchedCount === 1
}

export async function findPendingCreation(channel: string, key: string): Promise<IPendingWrite | null> {
    await dbConnect()
    return PendingWrite.findOne({ _id: pendingWriteId(channel, key), op: "upsert" }).lean()
}

export async function removePendingCreation(channel: string, key: string): Promise<boolean> {
    await dbConnect()
    return (await PendingWrite.deleteOne({ _id: pendingWriteId(channel, key), op: "upsert" })).deletedCount === 1
}

/** Erros de rede seguidos antes de interromper o lote (o Engramind continua fora). */
const UNAVAILABLE_BEFORE_STOP = 3
const BATCH = 200

async function deliver(entry: IPendingWrite, client: Awaited<ReturnType<typeof agentClient>>): Promise<void> {
    if (entry.op === "upsert") {
        // Mesmo limite do caminho direto: criação nova no canal do contato arquiva a menos recente.
        if (parseMemoryChannel(entry.channel)?.kind === "contato") await makeRoomForDelivery(entry, client)
        await withChannel(entry.channel, () => channelLabel(entry.channel), () => client.call("POST", "/v1/memories", { body: { ...entry.body, channel: entry.channel, key: entry.target, upsert: true } }))
        return
    }
    // Edição/arquivamento pelo id: o canal da memória é conferido antes (id de outro canal → descartado).
    const current = await getChannelMemory(entry.target, [entry.channel], client)
    if (!current) throw new MemoryGoneError()
    if (entry.op === "update") {
        await client.call("PATCH", `/v1/memories/${encodeURIComponent(current.id)}`, { body: entry.body })
        return
    }
    await archiveChannelMemory(current.id, client)
}

async function makeRoomForDelivery(entry: IPendingWrite, client: Awaited<ReturnType<typeof agentClient>>): Promise<void> {
    const exists = await activeKeyExists(entry.channel, entry.target, client).catch((error: unknown) => {
        // Canal ainda não criado: nada a arquivar (a entrega cria o canal).
        if (engramindCodeOf(error) === "CHANNEL_NOT_FOUND" || engramindCodeOf(error) === "CHANNEL_NOT_SUBSCRIBED") return true
        throw error
    })
    if (exists) return
    const archived = await makeRoomInChannel(entry.channel, entry.companyId, CONTACT_MEMORY_LIMIT, client)
    for (const memory of archived) {
        await recordAudit({ companyId: entry.companyId, userId: ORIGIN_AGENT.source, entidade: "MemoriaContato", entidadeId: memory.id, acao: "EXCLUIR", antes: { texto: memory.text }, depois: { autor: ORIGIN_AGENT.label, motivo: "limite" } })
    }
}

/** A memória da pendência não existe (mais) no canal da pendência: nada a entregar. */
class MemoryGoneError extends Error {
    constructor() {
        super("Memória não encontrada no canal")
        this.name = "MemoryGoneError"
    }
}

export interface FlushResult {
    delivered: number
    failed: number
    remaining: number
}

/** Entrega as pendências (cron e "Entregar agora"). Nunca lança por item; para quando o Engramind segue fora. */
export async function flushPendingWrites(): Promise<FlushResult> {
    await dbConnect()
    const entries = await PendingWrite.find({ failed: false }).sort({ createdAt: 1 }).limit(BATCH).lean()
    let delivered = 0
    let failed = 0
    if (entries.length) {
        let client: Awaited<ReturnType<typeof agentClient>> | null = null
        try {
            client = await agentClient()
        } catch (error) {
            engramindLog.warn({ err: messageOf(error), pending: entries.length }, "[engramind] pendências não entregues: Engramind indisponível")
        }
        let unavailable = 0
        for (const entry of client ? entries : []) {
            try {
                await deliver(entry, client!)
                await PendingWrite.deleteOne({ _id: entry._id, updatedAt: entry.updatedAt })
                delivered++
                unavailable = 0
                if (entry.contactId) await notifyContact(entry.companyId, entry.contactId)
            } catch (error) {
                const code = engramindCodeOf(error)
                // A memória editada/arquivada deixou de existir: nada a entregar.
                if (error instanceof MemoryGoneError || (entry.op !== "upsert" && code === "MEMORY_NOT_FOUND")) {
                    await PendingWrite.deleteOne({ _id: entry._id, updatedAt: entry.updatedAt })
                    continue
                }
                const giveUp = !isEngramindUnavailable(error)
                await PendingWrite.updateOne({ _id: entry._id, updatedAt: entry.updatedAt }, { $set: { lastError: messageOf(error).slice(0, 500), failed: giveUp }, $inc: { attempts: 1 } })
                if (giveUp) {
                    failed++
                    loggerFor({ companyId: entry.companyId }).warn({ channel: entry.channel, op: entry.op, err: messageOf(error) }, "[engramind] pendência recusada pelo Engramind")
                    continue
                }
                if (++unavailable >= UNAVAILABLE_BEFORE_STOP) break
            }
        }
    }
    const remaining = await PendingWrite.countDocuments({})
    const result = { delivered, failed, remaining }
    await EngramindState.updateOne({ _id: ENGRAMIND_STATE_ID }, { $set: { pendingWrites: { lastRunAt: new Date(), lastResult: result } } }, { upsert: true }).catch(() => undefined)
    if (delivered || failed) await publishEngramind({ type: "pending.updated" })
    return result
}

async function notifyContact(companyId: string, contactId: string): Promise<void> {
    const { notifyContactMemories } = await import("@/features/sales-agent/services/contact-memory-notify")
    await notifyContactMemories(companyId, contactId)
}

export interface PendingWritesSummary {
    total: number
    failures: Array<{ id: string; channel: string; op: PendingOp; error: string | null; failed: boolean; attempts: number }>
}

export async function pendingWritesSummary(): Promise<PendingWritesSummary> {
    await dbConnect()
    const [total, failures] = await Promise.all([
        PendingWrite.countDocuments({}),
        PendingWrite.find({ $or: [{ failed: true }, { attempts: { $gt: 0 } }] }).sort({ updatedAt: -1 }).limit(20).lean(),
    ])
    return { total, failures: failures.map((item) => ({ id: item._id, channel: item.channel, op: item.op, error: item.lastError, failed: item.failed, attempts: item.attempts })) }
}

export async function discardPendingWrite(id: string): Promise<boolean> {
    await dbConnect()
    return (await PendingWrite.deleteOne({ _id: id })).deletedCount === 1
}
