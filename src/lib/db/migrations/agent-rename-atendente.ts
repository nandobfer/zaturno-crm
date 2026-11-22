import { AiFeatureSettings } from "@/lib/db/models/AiFeatureSettings"
import { AuditLog } from "@/lib/db/models/AuditLog"
import { Integration } from "@/lib/db/models/Integration"
import { Quote } from "@/lib/db/models/Quote"
import { DEFAULT_CRON_JOBS, SALES_AGENT_KNOWLEDGE_CLEANUP_JOB_ID, SALES_AGENT_KNOWLEDGE_JOB_ID } from "@/lib/integrations/catalog"
import { logger } from "@/lib/logger"
import { EngramindState, PendingWrite } from "@/features/engramind/server/models"
import { ORIGIN_AGENT } from "@/features/engramind/constants"
import { SALES_AGENT_NAME } from "@/features/sales-agent/constants"
import type { Migration } from "./index"

/** Nome antigo do agente (ZC-21: "Agente Vendedor" passou a "Agente Atendente"). */
export const OLD_AGENT_NAME = "Agente Vendedor"
/** Expressão genérica antiga dos textos que vão ao modelo. */
export const OLD_AGENT_PHRASE = "agente de vendas"
export const NEW_AGENT_PHRASE = "agente de atendimento"

/** Instruções salvas de cada uso → texto com o nome novo (`null` quando não muda). */
export function renameInstructions(feature: string, instructions: unknown): string | null {
    if (typeof instructions !== "string") return null
    const next = feature === "sales-agent" ? instructions.replaceAll(OLD_AGENT_NAME, SALES_AGENT_NAME) : instructions.replaceAll(OLD_AGENT_PHRASE, NEW_AGENT_PHRASE)
    return next === instructions ? null : next
}

/** Instruções do Agente (nome) e da Leitura de documentos e do Resumo (expressão genérica), auditadas. */
export async function renameAiInstructions(): Promise<string[]> {
    const docs = (await AiFeatureSettings.find({
        $or: [
            { feature: "sales-agent", "settings.instructions": { $regex: OLD_AGENT_NAME } },
            { feature: { $in: ["knowledge-reading", "summary"] }, "settings.instructions": { $regex: OLD_AGENT_PHRASE } },
        ],
    }).lean()) as Array<{ feature: string; settings: Record<string, unknown> }>
    const changed: string[] = []
    for (const doc of docs) {
        const instructions = renameInstructions(doc.feature, doc.settings.instructions)
        if (!instructions) continue
        await AiFeatureSettings.updateOne({ feature: doc.feature }, { $set: { "settings.instructions": instructions, updatedBy: "system", updatedAt: new Date() } })
        await AuditLog.create({ companyId: null, userId: "system", entidade: "UsoIA", entidadeId: doc.feature, acao: "ATUALIZAR", timestamp: new Date(), dadosAnteriores: { instructions: doc.settings.instructions }, dadosNovos: { instructions } })
        changed.push(doc.feature)
    }
    return changed
}

/** Autoria dos envios de cotação feitos pelo agente: "Agente Vendedor (nome)" → "Agente Atendente (nome)" (update com pipeline: o Mongoose 9 exige `updatePipeline`). */
export async function renameQuoteSendAuthors(): Promise<number> {
    const prefix = `${OLD_AGENT_NAME} (`
    const { modifiedCount } = await Quote.updateMany({ envios: { $elemMatch: { userId: null, userNome: { $regex: `^${OLD_AGENT_NAME} \\(` } } } }, [
        {
            $set: {
                envios: {
                    $map: {
                        input: "$envios",
                        as: "envio",
                        in: {
                            $cond: [
                                { $and: [{ $eq: [{ $ifNull: ["$$envio.userId", null] }, null] }, { $eq: [{ $indexOfCP: [{ $ifNull: ["$$envio.userNome", ""] }, prefix] }, 0] }] },
                                { $mergeObjects: ["$$envio", { userNome: { $replaceOne: { input: "$$envio.userNome", find: prefix, replacement: `${SALES_AGENT_NAME} (` } } }] },
                                "$$envio",
                            ],
                        },
                    },
                },
            },
        },
    ], { updatePipeline: true })
    return modifiedCount
}

/** Rótulos salvos das rotinas internas da base de conhecimento (a lista salva dos Crons guarda o rótulo). */
export async function renameCronJobLabels(): Promise<number> {
    let modified = 0
    for (const id of [SALES_AGENT_KNOWLEDGE_JOB_ID, SALES_AGENT_KNOWLEDGE_CLEANUP_JOB_ID]) {
        const label = DEFAULT_CRON_JOBS.find((job) => job.id === id)?.label
        if (!label) continue
        const { modifiedCount } = await Integration.updateMany(
            { integrationId: "crons", "publicValues.jobs": { $elemMatch: { id, label: { $regex: OLD_AGENT_NAME } } } },
            { $set: { "publicValues.jobs.$[job].label": label } },
            { arrayFilters: [{ "job.id": id, "job.label": { $regex: OLD_AGENT_NAME } }] },
        )
        modified += modifiedCount
    }
    return modified
}

/** Estado da configuração automática do Engramind (rótulo do passo do agente) e pendências locais. */
export async function renameEngramindLocalData(): Promise<{ state: number; pending: number }> {
    const state = await EngramindState.updateMany({ "bootstrap.steps": { $elemMatch: { id: "agent", label: OLD_AGENT_NAME } } }, { $set: { "bootstrap.steps.$[step].label": SALES_AGENT_NAME } }, { arrayFilters: [{ "step.id": "agent", "step.label": OLD_AGENT_NAME }] })
    const pending = await PendingWrite.updateMany({ "body.origin.source": ORIGIN_AGENT.source, "body.origin.label": OLD_AGENT_NAME }, { $set: { "body.origin.label": SALES_AGENT_NAME } })
    return { state: state.modifiedCount, pending: pending.modifiedCount }
}

/**
 * ZC-21: "Agente Vendedor" → "Agente Atendente" nos dados gravados pelo sistema. A auditoria
 * (`audit_logs`, coleção capped: o Mongo recusa documento maior) e os logs ficam como histórico; o
 * Engramind é atualizado pela configuração automática. Idempotente; só operações diretas no modelo.
 */
export const agentRenameAtendenteMigration: Migration = {
    name: "agent-rename-atendente",
    async run() {
        const features = await renameAiInstructions()
        const quotes = await renameQuoteSendAuthors()
        const jobs = await renameCronJobLabels()
        const engramind = await renameEngramindLocalData()
        if (features.length || quotes || jobs || engramind.state || engramind.pending) logger.info({ features, quotes, jobs, ...engramind }, "[migration] Agente Vendedor renomeado para Agente Atendente nos dados gravados")
    },
}
