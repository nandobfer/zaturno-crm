import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { SalesAgentKnowledgeChunk } from "@/lib/db/models/SalesAgentKnowledgeChunk"
import { SalesAgentKnowledgeDocument, type ISalesAgentKnowledgeDocument } from "@/lib/db/models/SalesAgentKnowledgeDocument"
import { SalesAgentKnowledgeSuggestion } from "@/lib/db/models/SalesAgentKnowledgeSuggestion"
import { DomainError, fieldDomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { recordAudit } from "@/lib/audit/record"
import { loggerFor } from "@/lib/logger"
import { publishCompanyEvent } from "@/lib/pusher/channels"
import { runAfterResponse } from "@/lib/after-response"
import { deleteFiles, getUploadUrl, headFile } from "@/lib/storage/s3"
import { isSalesAgentKnowledgeKey, salesAgentKnowledgeKey, salesAgentKnowledgePrefix } from "@/lib/storage/keys"
import { availabilityOf, loadAiFeature } from "@/features/ai/server/settings"
import { assertCanConfigure } from "../services/settings-service"
import { KNOWLEDGE_AUDIT_ENTITY, KNOWLEDGE_EVENT, KNOWLEDGE_MAX_DOCUMENTS, KNOWLEDGE_MAX_FILE_BYTES, KNOWLEDGE_MESSAGES } from "./constants"
import type { KnowledgeCreateInput, KnowledgeUpdateInput, KnowledgeUploadUrlInput } from "./schemas"
import type { KnowledgeBaseDto, KnowledgeDocumentDto, KnowledgeUploadUrlDto } from "./types"
import { knowledgeFileType, knowledgeStatusOf, normalizeKnowledgeText } from "./utils"

/**
 * Documentos da base de conhecimento (SOMENTE servidor): lista, envio direto ao storage por URL
 * assinada (STD-038), confirmação, ativar/inativar, troca do arquivo, exclusão e nova tentativa. Toda
 * consulta filtra pela empresa; documento de outra empresa = 404. Mutações auditadas
 * (`BaseConhecimento`) e avisadas em tempo real (`sales-agent-knowledge-updated`, só ids).
 */

const notFound = () => new DomainError(404, "Documento não encontrado")

/** Validade da URL assinada de envio. */
const UPLOAD_URL_SECONDS = 120

function toDto(doc: ISalesAgentKnowledgeDocument, pending: number): KnowledgeDocumentDto {
    return {
        id: String(doc._id),
        nome: doc.nome,
        descricao: doc.descricao,
        formato: doc.arquivo.formato,
        nomeArquivo: doc.arquivo.nomeOriginal,
        tamanho: doc.arquivo.tamanho,
        enviadoEm: new Date(doc.createdAt).toISOString(),
        enviadoPor: doc.enviadoPor?.nome ?? null,
        ativo: doc.ativo,
        status: knowledgeStatusOf(doc),
        leitura: { estado: doc.leitura.estado, lidas: doc.leitura.unidadesLidas, total: doc.leitura.unidadesTotal, paginas: doc.leitura.paginas, erro: doc.leitura.erro },
        sugestoesPendentes: pending,
    }
}

async function readingAvailability() {
    const { settings } = await loadAiFeature("knowledge-reading")
    return availabilityOf("knowledge-reading", settings)
}

async function findDocument(ctx: CompanyContext, id: string): Promise<ISalesAgentKnowledgeDocument> {
    if (!Types.ObjectId.isValid(id)) throw notFound()
    const doc = (await SalesAgentKnowledgeDocument.findOne({ _id: new Types.ObjectId(id), companyId: new Types.ObjectId(ctx.companyId) }).lean()) as ISalesAgentKnowledgeDocument | null
    if (!doc) throw notFound()
    return doc
}

async function pendingCounts(companyId: string, ids: Types.ObjectId[]): Promise<Map<string, number>> {
    if (ids.length === 0) return new Map()
    const rows = await SalesAgentKnowledgeSuggestion.aggregate<{ _id: Types.ObjectId; total: number }>([
        { $match: { companyId: new Types.ObjectId(companyId), documentId: { $in: ids }, estado: "pendente" } },
        { $group: { _id: "$documentId", total: { $sum: 1 } } },
    ])
    return new Map(rows.map((row) => [String(row._id), row.total]))
}

export async function documentDto(companyId: string, doc: ISalesAgentKnowledgeDocument): Promise<KnowledgeDocumentDto> {
    return toDto(doc, (await pendingCounts(companyId, [doc._id])).get(String(doc._id)) ?? 0)
}

export async function listKnowledgeDocuments(ctx: CompanyContext): Promise<KnowledgeBaseDto> {
    await assertCanConfigure(ctx)
    await dbConnect()
    const docs = (await SalesAgentKnowledgeDocument.find({ companyId: new Types.ObjectId(ctx.companyId) }).sort({ createdAt: -1 }).lean()) as ISalesAgentKnowledgeDocument[]
    const pending = await pendingCounts(ctx.companyId, docs.map((doc) => doc._id))
    return { documentos: docs.map((doc) => toDto(doc, pending.get(String(doc._id)) ?? 0)), limite: KNOWLEDGE_MAX_DOCUMENTS, leitura: await readingAvailability() }
}

function assertFile(nomeArquivo: string, tamanho: number | null) {
    const type = knowledgeFileType(nomeArquivo)
    if (!type) throw fieldDomainError(422, KNOWLEDGE_MESSAGES.badFormat, "KNOWLEDGE_FORMAT", "arquivo")
    if (tamanho !== null && tamanho > KNOWLEDGE_MAX_FILE_BYTES) throw fieldDomainError(422, KNOWLEDGE_MESSAGES.tooLarge, "KNOWLEDGE_TOO_LARGE", "arquivo")
    if (tamanho === 0) throw fieldDomainError(422, KNOWLEDGE_MESSAGES.emptyFile, "KNOWLEDGE_EMPTY", "arquivo")
    return type
}

async function assertNewDocument(ctx: CompanyContext, nome: string, excludeId?: Types.ObjectId) {
    const companyId = new Types.ObjectId(ctx.companyId)
    const [count, sameName] = await Promise.all([
        SalesAgentKnowledgeDocument.countDocuments({ companyId }),
        SalesAgentKnowledgeDocument.exists({ companyId, nomeChave: normalizeKnowledgeText(nome), ...(excludeId ? { _id: { $ne: excludeId } } : {}) }),
    ])
    if (!excludeId && count >= KNOWLEDGE_MAX_DOCUMENTS) throw new DomainError(422, KNOWLEDGE_MESSAGES.tooMany, "KNOWLEDGE_LIMIT")
    if (sameName) throw fieldDomainError(409, KNOWLEDGE_MESSAGES.nameTaken, "KNOWLEDGE_NAME_TAKEN", "nome")
}

async function assertReadingAvailable() {
    const availability = await readingAvailability()
    if (!availability.available) throw new DomainError(409, KNOWLEDGE_MESSAGES.aiUnavailable, "AI_UNAVAILABLE")
}

/**
 * URL assinada de PUT do arquivo. Documento novo: valida nome, contagem e o uso de IA antes de o
 * navegador subir 50 MB à toa. Troca: o documento precisa existir na empresa; a versão seguinte
 * entra na chave (o arquivo anterior só sai quando a troca é confirmada).
 */
export async function createKnowledgeUploadUrl(ctx: CompanyContext, input: KnowledgeUploadUrlInput): Promise<KnowledgeUploadUrlDto> {
    await assertCanConfigure(ctx)
    await dbConnect()
    const type = assertFile(input.nomeArquivo, input.tamanho)
    let documentId: string
    let versao = 1
    if (input.documentId) {
        const doc = await findDocument(ctx, input.documentId)
        documentId = String(doc._id)
        versao = doc.leitura.versao + 1
    } else {
        if (!input.nome) throw fieldDomainError(422, "Informe o nome", "KNOWLEDGE_NAME_REQUIRED", "nome")
        await assertNewDocument(ctx, input.nome)
        documentId = String(new Types.ObjectId())
    }
    await assertReadingAvailable()
    const key = salesAgentKnowledgeKey(ctx.companyId, documentId, versao, input.nomeArquivo)
    try {
        // Validade curta (STD-038: até 5 min): o S3 confere a assinatura no início do PUT, então o envio longo segue valendo.
        // Tamanho assinado (STD-038): arquivo de outro tamanho é recusado pelo storage; a confirmação ainda confere no storage.
        return { documentId, key, uploadUrl: await getUploadUrl(key, type.mimeType, UPLOAD_URL_SECONDS, "browser", input.tamanho, { signSize: true }), mimeType: type.mimeType }
    } catch {
        throw new DomainError(503, "O armazenamento de arquivos não está configurado. Fale com o administrador.", "STORAGE_UNAVAILABLE")
    }
}

/** Confere no storage o arquivo enviado (existe, não está vazio e não passa de 50 MB) — o tamanho declarado não vale. */
async function storedSize(key: string): Promise<number> {
    const head = await headFile(key).catch(() => null)
    if (!head?.contentLength) {
        if (head) throw fieldDomainError(422, KNOWLEDGE_MESSAGES.emptyFile, "KNOWLEDGE_EMPTY", "arquivo")
        throw fieldDomainError(422, KNOWLEDGE_MESSAGES.uploadMissing, "KNOWLEDGE_UPLOAD_MISSING", "arquivo")
    }
    if (head.contentLength > KNOWLEDGE_MAX_FILE_BYTES) {
        await deleteFiles([key]).catch(() => undefined)
        throw fieldDomainError(422, KNOWLEDGE_MESSAGES.tooLarge, "KNOWLEDGE_TOO_LARGE", "arquivo")
    }
    return head.contentLength
}

function kickReading(companyId: string, documentId: string) {
    runAfterResponse("sales-agent-knowledge-read", async () => {
        const { runKnowledgeReading } = await import("./reading-service")
        await runKnowledgeReading({ companyId, documentId })
    })
}

async function publish(companyId: string, documentId: string, extra: Record<string, unknown> = {}) {
    await publishCompanyEvent({ companyId, filialId: null, event: KNOWLEDGE_EVENT, payload: { documentId, ...extra } })
}

const auditView = (doc: Pick<ISalesAgentKnowledgeDocument, "nome" | "descricao" | "ativo" | "arquivo">) => ({ nome: doc.nome, descricao: doc.descricao, ativo: doc.ativo, arquivo: doc.arquivo.nomeOriginal, tamanho: doc.arquivo.tamanho })

/** Documento já criado com este id (confirmação reenviada: duplo clique ou nova tentativa da rede). */
async function confirmedBefore(ctx: CompanyContext, documentId: string): Promise<KnowledgeDocumentDto | null> {
    const doc = (await SalesAgentKnowledgeDocument.findOne({ _id: new Types.ObjectId(documentId), companyId: new Types.ObjectId(ctx.companyId) }).lean()) as ISalesAgentKnowledgeDocument | null
    return doc ? documentDto(ctx.companyId, doc) : null
}

/**
 * Confirma o envio: cria o documento em "Processando" e começa a leitura depois da resposta. Idempotente pelo
 * `documentId`: a confirmação reenviada devolve o documento já criado (sem nova auditoria nem outra leitura).
 */
export async function createKnowledgeDocument(ctx: CompanyContext, input: KnowledgeCreateInput): Promise<KnowledgeDocumentDto> {
    await assertCanConfigure(ctx)
    await dbConnect()
    if (!Types.ObjectId.isValid(input.documentId) || !isSalesAgentKnowledgeKey(input.key, ctx.companyId, input.documentId)) throw fieldDomainError(422, KNOWLEDGE_MESSAGES.uploadMissing, "KNOWLEDGE_UPLOAD_MISSING", "arquivo")
    const repeated = await confirmedBefore(ctx, input.documentId)
    if (repeated) return repeated
    const type = assertFile(input.nomeArquivo, null)
    await assertNewDocument(ctx, input.nome)
    await assertReadingAvailable()
    const tamanho = await storedSize(input.key)
    const now = new Date()
    const doc = {
        _id: new Types.ObjectId(input.documentId),
        companyId: new Types.ObjectId(ctx.companyId),
        nome: input.nome,
        nomeChave: normalizeKnowledgeText(input.nome),
        descricao: input.descricao,
        ativo: true,
        arquivo: { key: input.key, nomeOriginal: input.nomeArquivo, mimeType: type.mimeType, tamanho, formato: type.formato },
        leitura: { estado: "pendente" as const, versao: 1, unidadesTotal: 0, unidadesLidas: 0, paginas: null, erro: null, tentativas: 0, lockedUntil: null, iniciadaEm: null, concluidaEm: null, janelasAnalisadas: 0, sugestoes: 0 },
        enviadoPor: { userId: ctx.auth.userId, nome: ctx.auth.user.nome ?? null },
        createdBy: ctx.auth.userId,
        updatedBy: ctx.auth.userId,
        createdAt: now,
        updatedAt: now,
    }
    try {
        await SalesAgentKnowledgeDocument.create(doc)
    } catch (error) {
        if ((error as { code?: number }).code !== 11000) throw error
        // Duas confirmações ao mesmo tempo: a outra criou o documento. Senão, o nome foi tomado no meio.
        const repeatedNow = await confirmedBefore(ctx, input.documentId)
        if (repeatedNow) return repeatedNow
        throw fieldDomainError(409, KNOWLEDGE_MESSAGES.nameTaken, "KNOWLEDGE_NAME_TAKEN", "nome")
    }
    await recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade: KNOWLEDGE_AUDIT_ENTITY, entidadeId: input.documentId, acao: "CRIAR", depois: auditView(doc) })
    loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId }).info({ documentId: input.documentId, formato: type.formato, tamanho }, "[sales-agent] Documento enviado à base de conhecimento")
    await publish(ctx.companyId, input.documentId)
    kickReading(ctx.companyId, input.documentId)
    return toDto(doc as ISalesAgentKnowledgeDocument, 0)
}

/**
 * Ativar/inativar (sem mexer em trechos nem sugestões) ou trocar o arquivo: a versão sobe, a leitura
 * recomeça (o que estiver em andamento é descartado) e o arquivo anterior sai do storage.
 */
export async function updateKnowledgeDocument(ctx: CompanyContext, id: string, input: KnowledgeUpdateInput): Promise<KnowledgeDocumentDto> {
    await assertCanConfigure(ctx)
    await dbConnect()
    const before = await findDocument(ctx, id)
    const set: Record<string, unknown> = { updatedBy: ctx.auth.userId, updatedAt: new Date() }
    let replaced = false
    if (input.ativo !== undefined) set.ativo = input.ativo
    if (input.arquivo) {
        if (!isSalesAgentKnowledgeKey(input.arquivo.key, ctx.companyId, id) || input.arquivo.key === before.arquivo.key) throw fieldDomainError(422, KNOWLEDGE_MESSAGES.uploadMissing, "KNOWLEDGE_UPLOAD_MISSING", "arquivo")
        const type = assertFile(input.arquivo.nomeArquivo, null)
        await assertReadingAvailable()
        const tamanho = await storedSize(input.arquivo.key)
        Object.assign(set, {
            arquivo: { key: input.arquivo.key, nomeOriginal: input.arquivo.nomeArquivo, mimeType: type.mimeType, tamanho, formato: type.formato },
            leitura: { estado: "pendente", versao: before.leitura.versao + 1, unidadesTotal: 0, unidadesLidas: 0, paginas: null, erro: null, tentativas: 0, lockedUntil: null, iniciadaEm: null, concluidaEm: null, janelasAnalisadas: 0, sugestoes: 0 },
        })
        replaced = true
    }
    const after = (await SalesAgentKnowledgeDocument.findOneAndUpdate({ _id: before._id, companyId: before.companyId }, { $set: set }, { returnDocument: "after" }).lean()) as ISalesAgentKnowledgeDocument | null
    if (!after) throw notFound()
    if (replaced) {
        // Trechos e sugestões pendentes da versão anterior saem; as decididas ficam (recusa não volta).
        await Promise.all([
            SalesAgentKnowledgeChunk.deleteMany({ companyId: before.companyId, documentId: before._id }),
            SalesAgentKnowledgeSuggestion.deleteMany({ companyId: before.companyId, documentId: before._id, estado: "pendente" }),
            deleteFiles([before.arquivo.key]).catch(() => undefined),
        ])
    }
    await recordAudit({
        companyId: ctx.companyId,
        userId: ctx.auth.userId,
        authId: ctx.auth.authId,
        entidade: KNOWLEDGE_AUDIT_ENTITY,
        entidadeId: id,
        acao: "ATUALIZAR",
        antes: auditView(before),
        depois: auditView(after),
    })
    await publish(ctx.companyId, id)
    if (replaced) kickReading(ctx.companyId, id)
    return documentDto(ctx.companyId, after)
}

/** Exclui: arquivo(s), trechos e sugestões pendentes saem; as decididas ficam (recusa não volta). */
export async function deleteKnowledgeDocument(ctx: CompanyContext, id: string): Promise<void> {
    await assertCanConfigure(ctx)
    await dbConnect()
    const doc = await findDocument(ctx, id)
    await SalesAgentKnowledgeDocument.deleteOne({ _id: doc._id, companyId: doc.companyId })
    await Promise.all([
        SalesAgentKnowledgeChunk.deleteMany({ companyId: doc.companyId, documentId: doc._id }),
        SalesAgentKnowledgeSuggestion.deleteMany({ companyId: doc.companyId, documentId: doc._id, estado: "pendente" }),
        deleteFiles([doc.arquivo.key]).catch((error: unknown) => loggerFor({ companyId: ctx.companyId }).warn({ err: error, documentId: id, prefix: salesAgentKnowledgePrefix(ctx.companyId, id) }, "[sales-agent] Arquivo do documento não saiu do storage")),
    ])
    await recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade: KNOWLEDGE_AUDIT_ENTITY, entidadeId: id, acao: "EXCLUIR", antes: auditView(doc) })
    await publish(ctx.companyId, id, { removido: true })
}

/** "Tentar novamente": retoma do lote que falhou (o que já foi lido fica). */
export async function retryKnowledgeDocument(ctx: CompanyContext, id: string): Promise<KnowledgeDocumentDto> {
    await assertCanConfigure(ctx)
    await dbConnect()
    const doc = await findDocument(ctx, id)
    if (doc.leitura.estado !== "erro") throw new DomainError(409, "A leitura deste documento não está com erro", "KNOWLEDGE_NOT_FAILED")
    await assertReadingAvailable()
    const resumeAt = doc.leitura.unidadesTotal > 0 && doc.leitura.unidadesLidas >= doc.leitura.unidadesTotal ? "analisando" : doc.leitura.unidadesTotal > 0 ? "lendo" : "pendente"
    const after = (await SalesAgentKnowledgeDocument.findOneAndUpdate(
        { _id: doc._id, companyId: doc.companyId, "leitura.estado": "erro" },
        { $set: { "leitura.estado": resumeAt, "leitura.erro": null, "leitura.tentativas": 0, "leitura.lockedUntil": null, updatedBy: ctx.auth.userId, updatedAt: new Date() } },
        { returnDocument: "after" },
    ).lean()) as ISalesAgentKnowledgeDocument | null
    if (!after) throw notFound()
    await publish(ctx.companyId, id)
    kickReading(ctx.companyId, id)
    return documentDto(ctx.companyId, after)
}
