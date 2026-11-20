import type { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Company } from "@/lib/db/models/Company"
import { SalesAgentKnowledgeChunk } from "@/lib/db/models/SalesAgentKnowledgeChunk"
import { SalesAgentKnowledgeDocument } from "@/lib/db/models/SalesAgentKnowledgeDocument"
import { SalesAgentKnowledgeSuggestion } from "@/lib/db/models/SalesAgentKnowledgeSuggestion"
import { loggerFor } from "@/lib/logger"
import { salesAgentKnowledgeCompanyPrefix } from "@/lib/storage/keys"
import { deleteFiles, listObjectsPage } from "@/lib/storage/s3"
import { KNOWLEDGE_CLEANUP_GRACE_MS } from "./constants"

/**
 * Limpeza diária da base de conhecimento (rotina `agente-vendedor-limpeza-base`, SOMENTE servidor). Uma leitura
 * em andamento pode gravar depois que o documento foi excluído ou trocado, e um envio pode nunca ser confirmado;
 * a consulta já ignora esses restos, mas eles ocupam banco e storage. Por empresa, apaga só o que tem mais de
 * 24 h (`KNOWLEDGE_CLEANUP_GRACE_MS`):
 * - trechos de documento excluído ou de versão anterior à atual;
 * - sugestões PENDENTES de documento excluído (a impressão digital delas impediria a mesma sugestão de voltar
 *   noutro documento). Aceitas e recusadas ficam: são histórico e a recusa não pode voltar;
 * - arquivos sob `companies/{companyId}/sales-agent/knowledge/` que não são o arquivo atual de um documento.
 */

export interface KnowledgeCleanupDeps {
    now: () => number
}

interface CleanupCount {
    trechos: number
    sugestoes: number
    arquivos: number
}

async function orphanFiles(companyId: string, current: ReadonlySet<string>, before: Date): Promise<string[]> {
    const orphans: string[] = []
    let token: string | null = null
    do {
        const page = await listObjectsPage(token, salesAgentKnowledgeCompanyPrefix(companyId))
        // Sem data informada pelo provedor, o arquivo fica (nunca apaga o que não dá para datar).
        for (const object of page.objects) if (!current.has(object.key) && object.lastModified && object.lastModified < before) orphans.push(object.key)
        token = page.nextToken
    } while (token)
    return orphans
}

async function cleanCompany(companyId: Types.ObjectId, before: Date): Promise<CleanupCount> {
    const docs = await SalesAgentKnowledgeDocument.find({ companyId }).select("leitura.versao arquivo.key").lean()
    const old = { $lt: before }
    // Mantém a versão atual e as mais novas (o arquivo trocado durante a limpeza não perde os trechos novos).
    // `$nor` vazio é recusado pelo Mongo: sem documento, todo trecho antigo da empresa é órfão.
    const live = docs.map((doc) => ({ documentId: doc._id, versao: { $gte: doc.leitura.versao } }))
    const chunks = await SalesAgentKnowledgeChunk.deleteMany({ companyId, createdAt: old, ...(live.length ? { $nor: live } : {}) })
    const suggestions = await SalesAgentKnowledgeSuggestion.deleteMany({ companyId, estado: "pendente", createdAt: old, documentId: { $nin: docs.map((doc) => doc._id) } })
    const files = await orphanFiles(String(companyId), new Set(docs.map((doc) => doc.arquivo.key)), before)
    if (files.length) await deleteFiles(files)
    return { trechos: chunks.deletedCount, sugestoes: suggestions.deletedCount, arquivos: files.length }
}

/** Uma rodada em todas as empresas; a falha de uma não para as outras (a rotina termina com erro no fim). */
export async function runKnowledgeCleanup(deps: KnowledgeCleanupDeps = { now: () => Date.now() }): Promise<string> {
    await dbConnect()
    const before = new Date(deps.now() - KNOWLEDGE_CLEANUP_GRACE_MS)
    const companies = await Company.find({}).select("_id").lean()
    const total: CleanupCount = { trechos: 0, sugestoes: 0, arquivos: 0 }
    let failures = 0
    for (const company of companies) {
        const log = loggerFor({ companyId: String(company._id), module: "sales-agent-knowledge" })
        try {
            const count = await cleanCompany(company._id, before)
            total.trechos += count.trechos
            total.sugestoes += count.sugestoes
            total.arquivos += count.arquivos
            if (count.trechos + count.sugestoes + count.arquivos > 0) log.info(count, "[sales-agent] Órfãos da base de conhecimento apagados")
        } catch (error) {
            failures += 1
            log.error({ err: error }, "[sales-agent] Falha na limpeza da base de conhecimento")
        }
    }
    const summary = `${total.trechos} trecho(s), ${total.sugestoes} sugestão(ões) e ${total.arquivos} arquivo(s) órfãos apagados`
    if (failures) throw new Error(`${summary}; falhou em ${failures} empresa(s) (ver o log)`)
    return summary
}
