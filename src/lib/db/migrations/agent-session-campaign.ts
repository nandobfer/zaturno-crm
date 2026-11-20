import mongoose from "mongoose"
import { runAfterResponse } from "@/lib/after-response"
import { AgentSession, type IAgentSession } from "@/lib/db/models/AgentSession"
import { Message, type IMessage } from "@/lib/db/models/Message"
import { logger } from "@/lib/logger"
import type { Migration } from "./index"

/**
 * Campanha dos atendimentos antigos do Agente Vendedor (GO-DEV-753): o atendimento é da campanha
 * quando começou com a resposta do cliente a uma mensagem dela. Para cada atendimento sem o campo,
 * procura a mensagem de entrada com `campanhaId` da conversa recebida até 5 min antes do início
 * (a que abriu o atendimento) e grava a campanha, ou `null`. Roda depois da resposta, em lotes, e
 * só grava o marcador ao terminar (uma execução interrompida continua no próximo boot).
 */

const MARKER = "agent-session-campaign"
const BATCH = 200
const WINDOW_MS = 5 * 60_000

function markers() {
    return mongoose.connection.db?.collection<{ _id: string; em: Date }>("schema_migrations") ?? null
}

export async function backfillAgentSessionCampaign(): Promise<number> {
    const store = markers()
    if (!store || (await store.findOne({ _id: MARKER }))) return 0
    let linked = 0
    let lastId: mongoose.Types.ObjectId | null = null
    for (;;) {
        const batch = (await AgentSession.find({ campanhaId: { $exists: false }, ...(lastId ? { _id: { $gt: lastId } } : {}) })
            .sort({ _id: 1 })
            .limit(BATCH)
            .select("_id companyId conversationId iniciadoEm")
            .lean()) as Array<Pick<IAgentSession, "_id" | "companyId" | "conversationId" | "iniciadoEm">>
        if (batch.length === 0) break
        for (const session of batch) {
            const start = new Date(session.iniciadoEm)
            const message = (await Message.findOne({
                companyId: session.companyId,
                conversationId: session.conversationId,
                direcao: "entrada",
                campanhaId: { $ne: null },
                enviadaEm: { $gte: new Date(start.getTime() - WINDOW_MS), $lte: start },
            })
                .sort({ enviadaEm: -1 })
                .select("campanhaId")
                .lean()) as Pick<IMessage, "campanhaId"> | null
            await AgentSession.updateOne({ _id: session._id }, { $set: { campanhaId: message?.campanhaId ?? null } })
            if (message?.campanhaId) linked += 1
        }
        lastId = batch[batch.length - 1]!._id
    }
    await store.updateOne({ _id: MARKER }, { $setOnInsert: { em: new Date() } }, { upsert: true })
    if (linked) logger.info({ linked }, "[migration] Atendimentos do agente ligados à campanha")
    return linked
}

let scheduled = false

export const agentSessionCampaignMigration: Migration = {
    name: MARKER,
    async run() {
        if (scheduled) return
        scheduled = true
        runAfterResponse("agent-session-campaign", async () => {
            try {
                await backfillAgentSessionCampaign()
            } finally {
                scheduled = false
            }
        })
    },
}
