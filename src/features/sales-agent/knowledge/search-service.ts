import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { SalesAgentKnowledgeChunk, type ISalesAgentKnowledgeChunk } from "@/lib/db/models/SalesAgentKnowledgeChunk"
import { SalesAgentKnowledgeDocument } from "@/lib/db/models/SalesAgentKnowledgeDocument"
import { loggerFor } from "@/lib/logger"
import { searchTokens } from "../utils/catalog-search"
import type { KnowledgePort, KnowledgeSnippetView } from "../engine/types"
import { KNOWLEDGE_SEARCH_LIMIT, KNOWLEDGE_SNIPPET_CHARS } from "./constants"
import { normalizeKnowledgeText } from "./utils"

/**
 * Consulta do agente à base de conhecimento (SOMENTE servidor): só documentos ATIVOS e LIDOS da
 * empresa. Recupera pelo índice de texto em português (sem vetores: o Mongo do Docker é o comum) e
 * reordena: palavra-chave no trecho e trecho ligado aos produtos da conversa pesam mais.
 */

const CONSULTABLE = { ativo: true, "leitura.estado": "pronta" } as const

/** A empresa tem documento consultável? (o agente só ganha a ferramenta com ele). */
export async function hasConsultableKnowledge(companyId: string): Promise<boolean> {
    await dbConnect()
    return Boolean(await SalesAgentKnowledgeDocument.exists({ companyId: new Types.ObjectId(companyId), ...CONSULTABLE }))
}

type ScoredChunk = ISalesAgentKnowledgeChunk & { score?: number }

/** Ordena os trechos (puro): pontuação do texto + palavras-chave presentes + produto da conversa. */
export function rankSnippets(chunks: readonly ScoredChunk[], termos: readonly string[], produtos: readonly string[]): ScoredChunk[] {
    const keys = [...new Set(termos.flatMap((termo) => [normalizeKnowledgeText(termo), ...searchTokens(termo)]).filter((key) => key.length >= 2))]
    const wanted = new Set(produtos)
    const scored = chunks.map((chunk) => {
        const text = normalizeKnowledgeText(`${chunk.texto} ${chunk.modelos.join(" ")}`)
        const hits = keys.filter((key) => text.includes(key)).length
        const product = chunk.productIds.some((id) => wanted.has(String(id))) ? 3 : 0
        return { chunk, rank: (chunk.score ?? 0) + hits + product }
    })
    return scored.sort((a, b) => b.rank - a.rank).map((item) => item.chunk)
}

const snippet = (text: string) => (text.length > KNOWLEDGE_SNIPPET_CHARS ? `${text.slice(0, KNOWLEDGE_SNIPPET_CHARS).trimEnd()}…` : text)

export function createKnowledgePort(companyId: string): KnowledgePort {
    const company = new Types.ObjectId(companyId)
    return {
        async search({ pergunta, termos, produtos }): Promise<KnowledgeSnippetView[]> {
            await dbConnect()
            const docs = await SalesAgentKnowledgeDocument.find({ companyId: company, ...CONSULTABLE }).select("nome leitura.versao").lean()
            if (docs.length === 0) return []
            const names = new Map(docs.map((doc) => [String(doc._id), doc.nome]))
            const versions = docs.map((doc) => ({ documentId: doc._id, versao: doc.leitura.versao }))
            const query = [pergunta, ...termos].join(" ").slice(0, 500)
            const productIds = produtos.filter((id) => Types.ObjectId.isValid(id)).map((id) => new Types.ObjectId(id))
            try {
                const [byText, byProduct] = await Promise.all([
                    SalesAgentKnowledgeChunk.find({ companyId: company, $or: versions, $text: { $search: query } }, { score: { $meta: "textScore" } })
                        .sort({ score: { $meta: "textScore" } })
                        .limit(30)
                        .lean() as Promise<ScoredChunk[]>,
                    productIds.length ? (SalesAgentKnowledgeChunk.find({ companyId: company, $or: versions, productIds: { $in: productIds } }).limit(10).lean() as Promise<ScoredChunk[]>) : Promise.resolve([] as ScoredChunk[]),
                ])
                const unique = new Map<string, ScoredChunk>()
                for (const chunk of [...byText, ...byProduct]) if (!unique.has(String(chunk._id))) unique.set(String(chunk._id), chunk)
                return rankSnippets([...unique.values()], [pergunta, ...termos], produtos)
                    .slice(0, KNOWLEDGE_SEARCH_LIMIT)
                    .map((chunk) => ({ documento: names.get(String(chunk.documentId)) ?? "Documento", origem: chunk.origem, texto: snippet(chunk.texto) }))
            } catch (error) {
                // Sem o índice de texto (migração pendente) a consulta falha: o agente segue sem a base.
                loggerFor({ companyId, module: "sales-agent-knowledge" }).warn({ err: error instanceof Error ? error.message : String(error) }, "[sales-agent] Consulta à base de conhecimento falhou")
                return []
            }
        },
    }
}
