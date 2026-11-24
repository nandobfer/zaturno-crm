import { randomUUID } from "node:crypto"
import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { recordAudit } from "@/lib/audit/record"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { WhatsAppTemplate, WhatsAppTemplateSync, type IWhatsAppTemplate } from "@/lib/db/models/WhatsAppTemplate"
import { WhatsAppNumber } from "@/lib/db/models/WhatsAppNumber"
import { loggerFor, logger } from "@/lib/logger"
import { publishWhatsAppEvent } from "../realtime"
import { safeFileName } from "@/lib/storage/keys"
import { getFileBuffer, getFileUrl, getUploadUrl } from "@/lib/storage/s3"
import { integrationDebug } from "@/lib/integrations/debug"
import { TEMPLATE_LANGUAGE, type MediaRegisterData, type MediaUploadUrlData, type TemplateFormData } from "@/features/settings/schemas/whatsapp-template.schema"
import type { TemplateMediaDto, TemplateMediaUploadUrlDto, TemplateRejectionDetails, WhatsAppTemplateDto, WhatsAppTemplateListDto } from "@/features/settings/types"
import { WHATSAPP_NOT_CONFIGURED_MESSAGE, WHATSAPP_TEMPLATES_EVENT } from "../constants"
import { loadNumber, requireCompanyNumber, resolveCompanyNumber, setNumberStatus, type NumberCredentials } from "../numbers/credentials"
import { graphRequest, type GraphError, type GraphResult } from "../meta/graph-client"
import { classifyMetaFailure, failureMessage } from "../meta/failure-classifier"
import { decodeMetaComponents, formToMetaComponents, toQualityScore, toTemplateCategory, toTemplateDto, toTemplateStatus, type TemplateRecordView } from "./codec"

/**
 * Templates do WhatsApp da empresa (Configurações › WhatsApp › Templates): a Meta é a fonte; o CRM
 * guarda uma cópia por WABA (`whatsapp_templates`) e QUAL EMPRESA criou cada um (`ownerCompanyId`).
 * Com vários números (ZC-37), toda operação recebe o número (`numberId`): os templates são os da WABA dele;
 * sem número informado vale o único ativo da empresa (`requireCompanyNumber`).
 * Sincroniza pelo botão, ao abrir a lista quando a cópia tem mais de 10 min e pelos eventos de
 * template do webhook. Só a empresa dona edita e exclui (`canEdit`/`canDelete`/`lockReason`).
 * Auditoria `TemplateWhatsApp`; tempo real `whatsapp-templates-updated`.
 */

export const WHATSAPP_TEMPLATE_AUDIT_ENTITY = "TemplateWhatsApp"
const TEMPLATE_FIELDS = "id,name,language,status,category,components,rejected_reason,quality_score,parameter_format"
const MAX_TEMPLATE_PAGES = 50
const STALE_MS = 10 * 60 * 1000
const dbg = integrationDebug("meta")

export const templateMediaPrefix = (companyId: string) => `companies/${companyId}/whatsapp-templates/`

const requireNumber = (ctx: CompanyContext, numberId?: string | null): Promise<NumberCredentials> => requireCompanyNumber(ctx.companyId, numberId)

export function recordView(doc: IWhatsAppTemplate): TemplateRecordView {
    return {
        templateId: doc.templateId,
        wabaId: doc.wabaId,
        name: doc.name,
        language: doc.language,
        category: doc.category,
        status: doc.status,
        rejectedReason: doc.rejectedReason,
        qualityScore: doc.qualityScore,
        header: doc.header,
        body: doc.body,
        footer: doc.footer,
        buttons: doc.buttons ?? [],
        ownerCompanyId: doc.ownerCompanyId ? String(doc.ownerCompanyId) : null,
        updatedAt: new Date(doc.updatedAt ?? doc.lastSyncedAt).toISOString(),
    }
}

interface MetaTemplateNode {
    id?: string
    name?: string
    language?: string
    status?: string
    category?: string
    components?: unknown
    rejected_reason?: string
    quality_score?: unknown
    parameter_format?: string
}

type TemplatePage = { data?: MetaTemplateNode[]; paging?: { next?: string } }

function snapshotOf(node: MetaTemplateNode, wabaId: string, now: Date) {
    const decoded = decodeMetaComponents(node.components)
    const rejected = node.rejected_reason && node.rejected_reason !== "NONE" ? node.rejected_reason : null
    return {
        wabaId,
        templateId: String(node.id),
        name: node.name ?? "",
        language: node.language ?? TEMPLATE_LANGUAGE,
        category: toTemplateCategory(node.category),
        status: toTemplateStatus(node.status),
        rejectedReason: rejected,
        qualityScore: toQualityScore(node.quality_score),
        ...decoded,
        lastSyncedAt: now,
        deletedAt: null,
    }
}

/** Erro de credencial (190) marca o número; o resto vira o texto do erro da sincronização. */
async function handleGraphError(number: NumberCredentials, error: GraphError): Promise<string> {
    const failure = classifyMetaFailure(error)
    if (failure.code === "CREDENTIALS_INVALID") await setNumberStatus(number.id, number.companyId, "credenciais_invalidas", failureMessage(failure))
    return failureMessage(failure)
}

/**
 * Lê TODAS as páginas de `GET /{waba}/message_templates` e atualiza a cópia da WABA: upsert por
 * `templateId` (o dono fica). Os que sumiram ficam `DELETED` **só com a leitura completa**: toda
 * página com `data` em lista e a última sem `paging.next`. Resposta sem `data` → falha sem apagar
 * nada; limite de páginas atingido → atualiza o que leu e não remove nenhum. Template gravado
 * depois do início da leitura (criado/editado pelo CRM no meio) nunca é removido. Falha grava
 * `syncError` (mantém a última sincronização boa) e nunca lança.
 */
export async function syncWabaTemplates(number: NumberCredentials, now = new Date()): Promise<{ ok: boolean; error: string | null }> {
    await dbConnect()
    const startedAt = now
    const seen = new Set<string>()
    let complete = false
    let path: string | undefined = `${number.wabaId}/message_templates`
    let query: Record<string, string> | undefined = { fields: TEMPLATE_FIELDS, limit: "100" }
    for (let page = 0; page < MAX_TEMPLATE_PAGES && path; page++) {
        const result: GraphResult<TemplatePage> = await graphRequest<TemplatePage>(path, { token: number.accessToken, query, label: "Sincronizar templates" })
        if (!result.ok) {
            const error = await handleGraphError(number, result.error)
            await WhatsAppTemplateSync.updateOne({ wabaId: number.wabaId }, { $set: { syncError: error, updatedAt: now } }, { upsert: true })
            dbg.warn(`Sincronização de templates falhou (WABA ${number.wabaId})`, { error })
            return { ok: false, error }
        }
        if (!Array.isArray(result.data?.data)) {
            const error = "Resposta inesperada da Meta ao listar os templates (sem a lista). Nada foi removido; tente sincronizar de novo."
            await WhatsAppTemplateSync.updateOne({ wabaId: number.wabaId }, { $set: { syncError: error, updatedAt: now } }, { upsert: true })
            dbg.warn(`Sincronização de templates sem lista na resposta (WABA ${number.wabaId}, página ${page + 1})`)
            return { ok: false, error }
        }
        const nodes = result.data.data.filter((node) => node.id && node.name)
        if (nodes.length) {
            await WhatsAppTemplate.bulkWrite(
                nodes.map((node) => {
                    seen.add(String(node.id))
                    return { updateOne: { filter: { templateId: String(node.id) }, update: { $set: snapshotOf(node, number.wabaId, now), $setOnInsert: { ownerCompanyId: null } }, upsert: true } }
                }),
            )
        }
        path = result.data.paging?.next
        query = undefined
        if (!path) complete = true
    }
    if (complete) {
        await WhatsAppTemplate.updateMany(
            { wabaId: number.wabaId, templateId: { $nin: [...seen] }, status: { $ne: "DELETED" }, lastSyncedAt: { $lt: startedAt } },
            { $set: { status: "DELETED", deletedAt: now, lastSyncedAt: now } },
        )
    } else {
        dbg.warn(`Templates da WABA ${number.wabaId} passam de ${MAX_TEMPLATE_PAGES} páginas: ${seen.size} atualizados e nenhum removido`)
    }
    await WhatsAppTemplateSync.updateOne({ wabaId: number.wabaId }, { $set: { lastSyncedAt: now, syncError: null, updatedAt: now } }, { upsert: true })
    dbg.info(`Templates sincronizados (WABA ${number.wabaId}): ${seen.size}`)
    return { ok: true, error: null }
}

async function companiesOfWaba(wabaId: string): Promise<string[]> {
    const rows = await WhatsAppNumber.find({ wabaId }).select({ companyId: 1 }).lean()
    // Vários números da mesma empresa na WABA: um aviso só por empresa.
    return [...new Set(rows.map((row) => String(row.companyId)))]
}

async function publishTemplatesChanged(wabaId: string, templateId?: string): Promise<void> {
    for (const companyId of await companiesOfWaba(wabaId)) {
        await publishWhatsAppEvent(companyId, WHATSAPP_TEMPLATES_EVENT, templateId ? { templateId } : {})
    }
}

/** Templates da WABA da empresa (sem os excluídos), com a sincronização automática quando a cópia envelheceu. */
async function listForNumber(ctx: CompanyContext, number: NumberCredentials, refresh: boolean): Promise<WhatsAppTemplateListDto> {
    await dbConnect()
    let state = await WhatsAppTemplateSync.findOne({ wabaId: number.wabaId }).lean()
    const stale = !state?.lastSyncedAt || Date.now() - new Date(state.lastSyncedAt).getTime() > STALE_MS
    if (refresh || stale) {
        const result = await syncWabaTemplates(number)
        state = await WhatsAppTemplateSync.findOne({ wabaId: number.wabaId }).lean()
        if (refresh && result.ok) await publishTemplatesChanged(number.wabaId)
    }
    const docs = (await WhatsAppTemplate.find({ wabaId: number.wabaId, status: { $ne: "DELETED" } }).lean()) as IWhatsAppTemplate[]
    return {
        registrationId: number.id,
        isGlobalWaba: false,
        templates: docs.map((doc) => toTemplateDto(recordView(doc), ctx.companyId)).sort((a, b) => a.name.localeCompare(b.name, "pt-BR")),
        lastSyncedAt: state?.lastSyncedAt ? new Date(state.lastSyncedAt).toISOString() : null,
        syncError: state?.syncError ?? null,
    }
}

export async function listCompanyTemplates(ctx: CompanyContext, refresh = false, numberId?: string | null): Promise<WhatsAppTemplateListDto> {
    if (refresh && !ctx.can("settings.whatsapp.templates")) throw new DomainError(403, "Você não tem permissão para sincronizar templates")
    return listForNumber(ctx, await requireNumber(ctx, numberId), refresh)
}

/**
 * Aprovados que o CRM envia (Marketing/Utilidade; autenticação tem fluxo próprio da Meta) da WABA do número. Sem
 * número ativo: lista vazia com o aviso; número informado de outra empresa, desativado ou faltando a escolha: o erro.
 */
export async function listSendableCompanyTemplates(ctx: CompanyContext, refresh = false, numberId?: string | null): Promise<WhatsAppTemplateListDto & { numero: string }> {
    const resolution = await resolveCompanyNumber(ctx.companyId, numberId)
    // Sem número: `registrationId` vazio e o aviso em `syncError` (as telas mostram "não configurado").
    if (!resolution.ok && resolution.reason === "not_configured") return { registrationId: "", isGlobalWaba: false, numero: "—", templates: [], lastSyncedAt: null, syncError: WHATSAPP_NOT_CONFIGURED_MESSAGE }
    const number = resolution.ok ? resolution.number : await requireNumber(ctx, numberId)
    const list = await listForNumber(ctx, number, refresh)
    return {
        ...list,
        numero: number.displayPhoneNumber ?? number.phoneNumberId,
        templates: list.templates.filter((template) => template.status === "APPROVED" && template.category !== "AUTHENTICATION"),
    }
}

async function findTemplate(ctx: CompanyContext, number: NumberCredentials, templateId: string): Promise<IWhatsAppTemplate> {
    const doc = (await WhatsAppTemplate.findOne({ templateId, wabaId: number.wabaId, status: { $ne: "DELETED" } }).lean()) as IWhatsAppTemplate | null
    if (!doc) throw new DomainError(404, "Template não encontrado", "TEMPLATE_NOT_FOUND")
    void ctx
    return doc
}

async function findOwnTemplate(ctx: CompanyContext, number: NumberCredentials, templateId: string) {
    const doc = await findTemplate(ctx, number, templateId)
    const dto = toTemplateDto(recordView(doc), ctx.companyId)
    if (!dto.ownedByCompany) {
        const message = dto.lockReason === "other_company" ? "Só a empresa que criou o template pode alterá-lo" : "Este template foi criado fora do CRM e não pode ser alterado por aqui"
        throw new DomainError(403, message, "TEMPLATE_NOT_OWNED")
    }
    return { doc, dto }
}

function rejection(error: GraphError): never {
    const reason = error.details ?? error.title ?? error.message
    const details: TemplateRejectionDetails = { fieldErrors: [{ field: "root", reason }] }
    throw new DomainError(422, `A Meta recusou o template: ${reason}`, "TEMPLATE_REJECTED", details)
}

async function audit(ctx: CompanyContext, acao: "CRIAR" | "ATUALIZAR" | "EXCLUIR", templateId: string, antes: Record<string, unknown> | undefined, depois: Record<string, unknown> | undefined) {
    await recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade: WHATSAPP_TEMPLATE_AUDIT_ENTITY, entidadeId: templateId, acao, antes, depois })
    loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId }).info({ templateId, acao }, "[whatsapp] Template alterado")
}

/** Lê o nó do template na Meta e grava a cópia (depois de criar/editar). */
async function refreshOne(number: NumberCredentials, templateId: string, owner: Types.ObjectId | null): Promise<IWhatsAppTemplate | null> {
    const result = await graphRequest<MetaTemplateNode>(templateId, { token: number.accessToken, query: { fields: TEMPLATE_FIELDS }, label: "Ler template" })
    if (!result.ok || !result.data.id) return null
    return (await WhatsAppTemplate.findOneAndUpdate(
        { templateId },
        { $set: snapshotOf(result.data, number.wabaId, new Date()), ...(owner ? { $setOnInsert: { ownerCompanyId: owner } } : { $setOnInsert: { ownerCompanyId: null } }) },
        { upsert: true, returnDocument: "after" },
    ).lean()) as IWhatsAppTemplate
}

export async function createCompanyTemplate(ctx: CompanyContext, form: TemplateFormData, numberId?: string | null): Promise<WhatsAppTemplateDto> {
    if (!ctx.can("settings.whatsapp.templates")) throw new DomainError(403, "Você não tem permissão para criar templates")
    const number = await requireNumber(ctx, numberId)
    const result = await graphRequest<{ id?: string; status?: string; category?: string }>(`${number.wabaId}/message_templates`, {
        method: "POST",
        token: number.accessToken,
        json: { name: form.name, language: TEMPLATE_LANGUAGE, category: form.category, components: formToMetaComponents(form) },
        label: "Criar template",
    })
    if (!result.ok) {
        await handleGraphError(number, result.error)
        if (result.error.httpStatus === 0 || result.error.httpStatus >= 500) throw new DomainError(503, "A Meta não respondeu. Tente de novo em instantes.", "META_UNAVAILABLE")
        rejection(result.error)
    }
    const templateId = String(result.data.id)
    const owner = new Types.ObjectId(ctx.companyId)
    const now = new Date()
    const doc =
        (await refreshOne(number, templateId, owner)) ??
        ((await WhatsAppTemplate.findOneAndUpdate(
            { templateId },
            {
                $set: { wabaId: number.wabaId, name: form.name, language: TEMPLATE_LANGUAGE, category: form.category, status: toTemplateStatus(result.data.status ?? "PENDING"), lastSyncedAt: now, ...decodeMetaComponents(formToMetaComponents(form)) },
                $setOnInsert: { ownerCompanyId: owner },
            },
            { upsert: true, returnDocument: "after" },
        ).lean()) as IWhatsAppTemplate)
    await WhatsAppTemplate.updateOne({ templateId, ownerCompanyId: null }, { $set: { ownerCompanyId: owner } })
    await audit(ctx, "CRIAR", templateId, undefined, { nome: form.name, categoria: form.category, status: doc.status })
    await publishTemplatesChanged(number.wabaId, templateId)
    return toTemplateDto({ ...recordView(doc), ownerCompanyId: ctx.companyId }, ctx.companyId)
}

export async function updateCompanyTemplate(ctx: CompanyContext, templateId: string, form: TemplateFormData, numberId?: string | null): Promise<WhatsAppTemplateDto> {
    if (!ctx.can("settings.whatsapp.templates")) throw new DomainError(403, "Você não tem permissão para editar templates")
    const number = await requireNumber(ctx, numberId)
    const { dto } = await findOwnTemplate(ctx, number, templateId)
    if (!dto.canEdit) throw new DomainError(409, "A Meta só permite editar templates aprovados, rejeitados ou pausados", "TEMPLATE_NOT_EDITABLE")
    const result = await graphRequest(templateId, { method: "POST", token: number.accessToken, json: { category: form.category, components: formToMetaComponents(form) }, label: "Editar template" })
    if (!result.ok) {
        await handleGraphError(number, result.error)
        if (result.error.httpStatus === 0 || result.error.httpStatus >= 500) throw new DomainError(503, "A Meta não respondeu. Tente de novo em instantes.", "META_UNAVAILABLE")
        rejection(result.error)
    }
    const doc = (await refreshOne(number, templateId, new Types.ObjectId(ctx.companyId))) ?? ((await WhatsAppTemplate.findOne({ templateId }).lean()) as IWhatsAppTemplate)
    await audit(ctx, "ATUALIZAR", templateId, { nome: dto.name, status: dto.status, categoria: dto.category }, { status: doc.status, categoria: form.category })
    await publishTemplatesChanged(number.wabaId, templateId)
    return toTemplateDto(recordView(doc), ctx.companyId)
}

export async function deleteCompanyTemplate(ctx: CompanyContext, templateId: string, numberId?: string | null): Promise<{ templateId: string }> {
    if (!ctx.can("settings.whatsapp.templates")) throw new DomainError(403, "Você não tem permissão para excluir templates")
    const number = await requireNumber(ctx, numberId)
    const { dto } = await findOwnTemplate(ctx, number, templateId)
    const result = await graphRequest(`${number.wabaId}/message_templates`, { method: "DELETE", token: number.accessToken, query: { hsm_id: templateId, name: dto.name }, label: "Excluir template" })
    if (!result.ok) {
        const message = await handleGraphError(number, result.error)
        throw new DomainError(result.error.httpStatus >= 500 || result.error.httpStatus === 0 ? 503 : 422, `A Meta recusou a exclusão: ${message}`, "TEMPLATE_DELETE_FAILED")
    }
    await WhatsAppTemplate.updateOne({ templateId }, { $set: { status: "DELETED", deletedAt: new Date() } })
    await audit(ctx, "EXCLUIR", templateId, { nome: dto.name, idioma: dto.language, status: dto.status }, undefined)
    await publishTemplatesChanged(number.wabaId, templateId)
    return { templateId }
}

/* ---------------------------------------------------------------- Cabeçalho de mídia */

/** URL assinada de PUT para o navegador enviar o exemplo direto ao storage. */
export async function createTemplateMediaUploadUrl(ctx: CompanyContext, input: MediaUploadUrlData, numberId?: string | null): Promise<TemplateMediaUploadUrlDto> {
    if (!ctx.can("settings.whatsapp.templates")) throw new DomainError(403, "Você não tem permissão para criar templates")
    await requireNumber(ctx, numberId)
    const key = `${templateMediaPrefix(ctx.companyId)}${randomUUID()}-${safeFileName(input.fileName)}`
    try {
        return { uploadUrl: await getUploadUrl(key, input.mimeType, undefined, "browser", input.size), key }
    } catch {
        throw new DomainError(409, "O storage de arquivos não está configurado. Peça a um administrador para configurá-lo em Administração › Integrações.", "STORAGE_NOT_CONFIGURED")
    }
}

/** Envia o exemplo à Meta pelo upload resumível (`/{app_id}/uploads`, App ID do número) e devolve o `mediaHandle`. */
export async function registerTemplateMedia(ctx: CompanyContext, input: MediaRegisterData, numberId?: string | null): Promise<TemplateMediaDto> {
    if (!ctx.can("settings.whatsapp.templates")) throw new DomainError(403, "Você não tem permissão para criar templates")
    // A chave precisa ser da própria empresa: nunca repassa arquivo de outra empresa.
    if (!input.key.startsWith(templateMediaPrefix(ctx.companyId)) || input.key.includes("..")) throw new DomainError(404, "Arquivo não encontrado", "MEDIA_NOT_FOUND")
    const number = await requireNumber(ctx, numberId)
    let bytes: Buffer
    try {
        bytes = await getFileBuffer(input.key)
    } catch {
        throw new DomainError(404, "Arquivo não encontrado no storage. Envie de novo.", "MEDIA_NOT_FOUND")
    }
    const mimeType = { IMAGE: "image/jpeg", VIDEO: "video/mp4", DOCUMENT: "application/pdf" }[input.format]
    const detected = /\.png$/i.test(input.fileName) ? "image/png" : mimeType
    const session = await graphRequest<{ id?: string }>(`${number.appId}/uploads`, {
        method: "POST",
        token: number.accessToken,
        query: { file_name: input.fileName, file_length: bytes.byteLength, file_type: detected },
        label: "Abrir upload do exemplo",
    })
    if (!session.ok || !session.data.id) throw new DomainError(502, `A Meta recusou o envio do exemplo: ${session.ok ? "sessão sem id" : (session.error.details ?? session.error.message)}`, "MEDIA_UPLOAD_FAILED")
    const uploaded = await graphRequest<{ h?: string }>(session.data.id, {
        method: "POST",
        binary: { data: new Uint8Array(bytes), headers: { Authorization: `OAuth ${number.accessToken}`, file_offset: "0", "Content-Type": detected } },
        label: "Enviar exemplo",
        timeoutMs: 120_000,
    })
    if (!uploaded.ok || !uploaded.data.h) throw new DomainError(502, `A Meta recusou o envio do exemplo: ${uploaded.ok ? "sem handle" : (uploaded.error.details ?? uploaded.error.message)}`, "MEDIA_UPLOAD_FAILED")
    loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId }).info({ format: input.format }, "[whatsapp] Exemplo de cabeçalho enviado à Meta")
    return { mediaHandle: uploaded.data.h, previewUrl: await getFileUrl(input.key, { audience: "browser" }).catch(() => null) }
}

/* ---------------------------------------------------------------- Eventos do webhook */

export interface TemplateWebhookUpdate {
    wabaId: string
    templateId: string
    kind: "status" | "quality" | "category"
    status?: string
    reason?: string | null
    qualityScore?: string
    category?: string
}

/**
 * Eventos de template da Meta (`message_template_status_update`, `_quality_update`,
 * `template_category_update`): atualiza a cópia e avisa as empresas da WABA. Template ainda
 * desconhecido dispara uma sincronização da WABA (com o token de um número dela).
 */
export async function applyTemplateWebhookUpdates(updates: readonly TemplateWebhookUpdate[]): Promise<number> {
    let applied = 0
    await dbConnect()
    for (const update of updates) {
        const $set: Record<string, unknown> = { lastSyncedAt: new Date() }
        if (update.kind === "status" && update.status) {
            $set.status = toTemplateStatus(update.status)
            $set.rejectedReason = update.reason && update.reason !== "NONE" ? update.reason : null
            if ($set.status === "DELETED") $set.deletedAt = new Date()
        }
        if (update.kind === "quality" && update.qualityScore) $set.qualityScore = toQualityScore(update.qualityScore)
        if (update.kind === "category" && update.category) $set.category = toTemplateCategory(update.category)
        const result = await WhatsAppTemplate.updateOne({ templateId: update.templateId }, { $set })
        if (result.matchedCount === 0) {
            const holder = await WhatsAppNumber.findOne({ wabaId: update.wabaId }).lean()
            const { credentialsOf } = await import("../numbers/credentials")
            const credentials = holder ? credentialsOf(holder) : null
            if (credentials) await syncWabaTemplates(credentials).catch((error: unknown) => logger.warn({ err: error }, "[whatsapp] Sincronização após evento de template falhou"))
        }
        applied += 1
        await publishTemplatesChanged(update.wabaId, update.templateId)
    }
    return applied
}

/** Template aprovado da WABA de um número ativo da empresa (envio pelo atendimento, proposta, cotação e campanha). */
export async function findApprovedCompanyTemplate(companyId: string, numberId: string | null | undefined, templateId: string): Promise<{ dto: WhatsAppTemplateDto; number: NumberCredentials } | null> {
    const resolution = await resolveCompanyNumber(companyId, numberId)
    if (!resolution.ok) return null
    const { number } = resolution
    const doc = (await WhatsAppTemplate.findOne({ templateId, wabaId: number.wabaId, status: "APPROVED" }).lean()) as IWhatsAppTemplate | null
    return doc ? { dto: toTemplateDto(recordView(doc), companyId), number } : null
}

/** Template de um envio já aceito pela Meta: vale mesmo com o número desativado depois do envio (só para registrar o texto). */
export async function findSentTemplate(companyId: string, numberId: string | null | undefined, templateId: string): Promise<WhatsAppTemplateDto | null> {
    const number = await loadNumber(companyId, numberId ?? null)
    if (!number) return null
    const doc = (await WhatsAppTemplate.findOne({ templateId, wabaId: number.wabaId }).lean()) as IWhatsAppTemplate | null
    return doc ? toTemplateDto(recordView(doc), companyId) : null
}
