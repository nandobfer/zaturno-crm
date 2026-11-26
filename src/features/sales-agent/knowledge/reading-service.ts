import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { SalesAgentKnowledgeChunk } from "@/lib/db/models/SalesAgentKnowledgeChunk"
import { SalesAgentKnowledgeDocument, type ISalesAgentKnowledgeDocument } from "@/lib/db/models/SalesAgentKnowledgeDocument"
import { loggerFor } from "@/lib/logger"
import { publishCompanyEvent } from "@/lib/pusher/channels"
import { getFileBuffer } from "@/lib/storage/s3"
import { generateAi } from "@/lib/ai/generate"
import { fallbackChoices, type KnowledgeReadingFeatureSettings } from "@/features/ai/schemas"
import { availabilityOf, loadAiFeature } from "@/features/ai/server/settings"
import { KNOWLEDGE_EVENT, KNOWLEDGE_LEASE_MS, KNOWLEDGE_MAX_ATTEMPTS, KNOWLEDGE_MESSAGES, KNOWLEDGE_PDF_BATCH_PAGES, KNOWLEDGE_RUN_BUDGET_MS } from "./constants"
import { extractDocx, extractSheet, extractTxt, KnowledgeReadError, pdfBatch, pdfPageCount } from "./extract"
import { analyzeKnowledgeDocument } from "./suggestion-service"
import { PAGE_MARKER_TEXT, pageBatches, pageChunks, type TextChunk } from "./utils"

/**
 * Leitura dos documentos da base (SOMENTE servidor), sem fila nem worker: começa depois da resposta
 * do envio (`runAfterResponse`) e continua pelo job interno do agendador (o mesmo motor no Docker e
 * na Vercel). Cada execução reivindica o documento com um lease no Mongo, avança lote a lote dentro
 * de um orçamento de tempo e grava o progresso; quem vier depois continua de onde parou. Toda
 * gravação confere a `versao`: trocar o arquivo (ou excluir) no meio descarta o resultado antigo.
 *
 * Etapas: `pendente` (abre o arquivo, conta páginas/linhas; Word/texto/planilha já viram trechos)
 * → `lendo` (o modelo transcreve cada lote de páginas do PDF/imagem em Markdown) → `analisando`
 * (sugestões e casamento modelo → produto) → `pronta`.
 */

type Doc = ISalesAgentKnowledgeDocument

/** Pausa antes de tentar de novo um lote que falhou. */
const RETRY_PAUSE_MS = 60_000

/** Ordem dos trechos: lote × 1000 + posição no lote (único por documento e versão). */
const ORDER_STEP = 1000

const PDF_INSTRUCTIONS = (first: number, last: number) =>
    `Transcreva em Markdown, fielmente, as páginas ${first} a ${last} deste documento (o arquivo tem só essas páginas, na ordem). Antes do conteúdo de cada página escreva, sozinho numa linha, o marcador ${PAGE_MARKER_TEXT(first)} (com o número real da página, de ${first} a ${last}). Preserve tabelas como tabelas Markdown, títulos, nomes de modelos, medidas e códigos exatamente como aparecem. Não resuma, não comente e não acrescente nada; página sem texto fica só com o marcador.`
const IMAGE_INSTRUCTIONS = `Transcreva em Markdown, fielmente, todo o texto desta imagem. Preserve tabelas como tabelas Markdown, nomes de modelos, medidas e códigos exatamente como aparecem. Não resuma nem comente.`

/** Tira a cerca ```markdown que alguns modelos põem em volta da resposta. */
export function cleanMarkdown(text: string): string {
    return text.replace(/^\s*```(?:markdown|md)?\s*\n/i, "").replace(/\n```\s*$/i, "").trim()
}

/** Markdown transcrito ou o motivo da falha do serviço de IA (pt-BR, sem segredos). */
export type TranscribeResult = { ok: true; text: string } | { ok: false; error: string }

export interface ReadingDeps {
    now: () => number
    /** Transcreve um arquivo (lote do PDF ou imagem) em Markdown. */
    transcribe: (input: { companyId: string; data: Uint8Array; mediaType: string; prompt: string }, settings: KnowledgeReadingFeatureSettings) => Promise<TranscribeResult>
}

const defaultDeps: ReadingDeps = {
    now: () => Date.now(),
    async transcribe(input, settings) {
        if (!settings.provider || !settings.model) return { ok: false, error: KNOWLEDGE_MESSAGES.aiUnavailable }
        const result = await generateAi({
            provider: settings.provider,
            model: settings.model,
            variant: settings.variant,
            temperature: settings.temperature ?? 0,
            maxOutputTokens: settings.maxOutputTokens,
            fallbacks: fallbackChoices(settings.fallbacks),
            instructions: settings.instructions,
            messages: [{ role: "user", content: [{ type: "text", text: input.prompt }, { type: "file", data: input.data, mediaType: input.mediaType }] }],
            timeoutMs: settings.timeoutSeconds * 1000,
            usage: { feature: "knowledge-reading", companyId: input.companyId },
        })
        return result.ok ? { ok: true, text: result.text } : { ok: false, error: result.error }
    },
}

/** Grava no documento SÓ se a versão ainda é a lida (trocado/excluído no meio = descarta). */
async function patch(doc: Doc, set: Record<string, unknown>): Promise<boolean> {
    const result = await SalesAgentKnowledgeDocument.updateOne({ _id: doc._id, companyId: doc.companyId, "leitura.versao": doc.leitura.versao }, { $set: { ...set, updatedAt: new Date() } })
    return result.modifiedCount > 0 || result.matchedCount > 0
}

async function saveChunks(doc: Doc, chunks: readonly TextChunk[], firstOrder: number): Promise<void> {
    if (chunks.length === 0) return
    const operations = chunks.map((chunk, index) => ({
        updateOne: {
            filter: { companyId: doc.companyId, documentId: doc._id, versao: doc.leitura.versao, ordem: firstOrder + index },
            update: { $setOnInsert: { companyId: doc.companyId, documentId: doc._id, versao: doc.leitura.versao, ordem: firstOrder + index, origem: chunk.origem, texto: chunk.texto, modelos: [], productIds: [], createdAt: new Date() } },
            upsert: true,
        },
    }))
    await SalesAgentKnowledgeChunk.bulkWrite(operations, { ordered: false })
}

async function fail(doc: Doc, message: string): Promise<void> {
    await patch(doc, { "leitura.estado": "erro", "leitura.erro": message, "leitura.lockedUntil": null })
    await publishCompanyEvent({ companyId: String(doc.companyId), filialId: null, event: KNOWLEDGE_EVENT, payload: { documentId: String(doc._id) } })
}

/** Abre o arquivo: conta as unidades de leitura; Word, texto e planilha já viram trechos. */
async function prepare(doc: Doc, buffer: Buffer): Promise<Partial<Doc["leitura"]>> {
    switch (doc.arquivo.formato) {
        case "pdf": {
            const pages = await pdfPageCount(buffer)
            return { estado: "lendo", paginas: pages, unidadesTotal: pageBatches(pages, KNOWLEDGE_PDF_BATCH_PAGES).length, unidadesLidas: 0 }
        }
        case "imagem":
            return { estado: "lendo", paginas: 1, unidadesTotal: 1, unidadesLidas: 0 }
        case "docx":
            await saveChunks(doc, await extractDocx(buffer), 0)
            return { estado: "analisando", unidadesTotal: 1, unidadesLidas: 1 }
        case "txt":
            await saveChunks(doc, extractTxt(buffer), 0)
            return { estado: "analisando", unidadesTotal: 1, unidadesLidas: 1 }
        case "planilha": {
            const { chunks, rows } = await extractSheet(buffer, { csv: doc.arquivo.mimeType === "text/csv" })
            await saveChunks(doc, chunks, 0)
            return { estado: "analisando", paginas: rows, unidadesTotal: 1, unidadesLidas: 1 }
        }
    }
}

/** Lê a próxima unidade (lote do PDF ou a imagem). Devolve o motivo da falha da IA (conta tentativa) ou `null` quando leu. */
async function readNextUnit(doc: Doc, buffer: Buffer, settings: KnowledgeReadingFeatureSettings, deps: ReadingDeps): Promise<string | null> {
    const unit = doc.leitura.unidadesLidas
    const companyId = String(doc.companyId)
    const pdf = doc.arquivo.formato === "pdf"
    const [first, last] = pdf ? pageBatches(doc.leitura.paginas ?? 0, KNOWLEDGE_PDF_BATCH_PAGES)[unit]! : [1, 1]
    const result = pdf
        ? await deps.transcribe({ companyId, data: await pdfBatch(buffer, first, last), mediaType: "application/pdf", prompt: PDF_INSTRUCTIONS(first, last) }, settings)
        : await deps.transcribe({ companyId, data: new Uint8Array(buffer), mediaType: doc.arquivo.mimeType, prompt: IMAGE_INSTRUCTIONS }, settings)
    if (!result.ok) return result.error
    await saveChunks(doc, pageChunks(cleanMarkdown(result.text), first), unit * ORDER_STEP)
    return null
}

async function claim(filter: Record<string, unknown>, now: number): Promise<Doc | null> {
    return (await SalesAgentKnowledgeDocument.findOneAndUpdate(
        { ...filter, "leitura.estado": { $in: ["pendente", "lendo", "analisando"] }, $or: [{ "leitura.lockedUntil": null }, { "leitura.lockedUntil": { $lte: new Date(now) } }] },
        { $set: { "leitura.lockedUntil": new Date(now + KNOWLEDGE_LEASE_MS) } },
        { returnDocument: "after" },
    ).lean()) as Doc | null
}

async function current(doc: Doc): Promise<Doc | null> {
    return (await SalesAgentKnowledgeDocument.findOne({ _id: doc._id, companyId: doc.companyId, "leitura.versao": doc.leitura.versao }).lean()) as Doc | null
}

/**
 * Avança a leitura de UM documento já reivindicado até terminar ou acabar o orçamento. Devolve o
 * estado em que parou.
 */
async function advance(claimed: Doc, deadline: number, deps: ReadingDeps): Promise<string> {
    const log = loggerFor({ companyId: String(claimed.companyId), module: "sales-agent-knowledge" })
    const { settings } = await loadAiFeature("knowledge-reading")
    let doc: Doc | null = claimed
    let buffer: Buffer | null = null
    /** Depois de uma falha, o documento espera um pouco antes da próxima tentativa (outra execução). */
    let holdUntil: Date | null = null
    const file = async () => (buffer ??= await getFileBuffer(claimed.arquivo.key))
    /** Falha da IA num lote ou numa análise: espera e tenta de novo; na última tentativa, erro com o motivo (retomável). */
    const retryLater = async (failed: Doc, reason: string): Promise<string> => {
        const tentativas = failed.leitura.tentativas + 1
        log.warn({ documentId: String(failed._id), estado: failed.leitura.estado, tentativas, erro: reason }, "[sales-agent] Falha da IA na leitura do documento")
        if (tentativas >= KNOWLEDGE_MAX_ATTEMPTS) {
            await fail(failed, KNOWLEDGE_MESSAGES.aiFailed(reason))
            return "erro"
        }
        await patch(failed, { "leitura.tentativas": tentativas })
        holdUntil = new Date(deps.now() + RETRY_PAUSE_MS)
        return failed.leitura.estado
    }
    if (!doc.leitura.iniciadaEm) await patch(doc, { "leitura.iniciadaEm": new Date() })
    try {
        while (doc && deps.now() < deadline) {
            if (doc.leitura.estado === "pendente") {
                await patch(doc, Object.fromEntries(Object.entries(await prepare(doc, await file())).map(([key, value]) => [`leitura.${key}`, value])))
            } else if (doc.leitura.estado === "lendo") {
                if (doc.leitura.unidadesLidas >= doc.leitura.unidadesTotal) {
                    await patch(doc, { "leitura.estado": "analisando" })
                } else {
                    const availability = await availabilityOf("knowledge-reading", settings)
                    if (!availability.available) {
                        await fail(doc, KNOWLEDGE_MESSAGES.aiUnavailable)
                        return "erro"
                    }
                    const failure = await readNextUnit(doc, await file(), settings, deps)
                    // `await` dentro do try: o finally só grava a pausa (lease) depois da tentativa contada.
                    if (failure !== null) return await retryLater(doc, failure)
                    await patch(doc, { "leitura.unidadesLidas": doc.leitura.unidadesLidas + 1, "leitura.tentativas": 0 })
                    await publishCompanyEvent({ companyId: String(doc.companyId), filialId: null, event: KNOWLEDGE_EVENT, payload: { documentId: String(doc._id) } })
                }
            } else if (doc.leitura.estado === "analisando") {
                const { done, count, error } = await analyzeKnowledgeDocument(doc, deadline, deps.now)
                if (error) return await retryLater(doc, error)
                if (!done) return "analisando"
                if (!(await patch(doc, { "leitura.estado": "pronta", "leitura.concluidaEm": new Date(), "leitura.sugestoes": count, "leitura.lockedUntil": null }))) return "descartada"
                log.info({ documentId: String(doc._id), sugestoes: count }, "[sales-agent] Documento lido")
                await publishCompanyEvent({ companyId: String(doc.companyId), filialId: null, event: KNOWLEDGE_EVENT, payload: { documentId: String(doc._id), lido: true } })
                return "pronta"
            } else return doc.leitura.estado
            doc = await current(doc)
        }
        return doc ? doc.leitura.estado : "descartada"
    } catch (error) {
        if (error instanceof KnowledgeReadError) {
            await fail(claimed, error.message)
            return "erro"
        }
        log.error({ err: error, documentId: String(claimed._id) }, "[sales-agent] Falha na leitura do documento")
        const latest = await current(claimed)
        if (latest) {
            const tentativas = latest.leitura.tentativas + 1
            if (tentativas >= KNOWLEDGE_MAX_ATTEMPTS) await fail(latest, KNOWLEDGE_MESSAGES.readError)
            else {
                await patch(latest, { "leitura.tentativas": tentativas })
                holdUntil = new Date(deps.now() + RETRY_PAUSE_MS)
            }
        }
        return "erro"
    } finally {
        await SalesAgentKnowledgeDocument.updateOne({ _id: claimed._id, companyId: claimed.companyId, "leitura.versao": claimed.leitura.versao }, { $set: { "leitura.lockedUntil": holdUntil } })
    }
}

/**
 * Lê (ou continua lendo) documentos: um específico (logo depois do envio) ou todos os pendentes
 * (job do agendador), dentro do orçamento de tempo. Devolve o resumo para o histórico da rotina.
 */
export async function runKnowledgeReading(target: { companyId?: string; documentId?: string } = {}, deps: ReadingDeps = defaultDeps): Promise<string> {
    await dbConnect()
    const deadline = deps.now() + KNOWLEDGE_RUN_BUDGET_MS
    const filter: Record<string, unknown> = {}
    if (target.companyId) filter.companyId = new Types.ObjectId(target.companyId)
    if (target.documentId) filter._id = new Types.ObjectId(target.documentId)
    const results: string[] = []
    while (deps.now() < deadline) {
        const doc = await claim(filter, deps.now())
        if (!doc) break
        results.push(await advance(doc, deadline, deps))
        if (target.documentId) break
    }
    return results.length ? `${results.length} documento(s): ${results.join(", ")}` : "Nenhum documento para ler"
}
