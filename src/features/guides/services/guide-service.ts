import { randomUUID } from "node:crypto"
import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Guide, GuideVersion, type IGuide } from "@/lib/db/models/Guide"
import { DomainError } from "@/lib/auth/company-route"
import type { AuthContext } from "@/lib/auth/context"
import { recordAudit } from "@/lib/audit/record"
import type { AcaoAuditoria } from "@/lib/db/models/AuditLog"
import { integrationChannel } from "@/lib/pusher/channel-names"
import { publishToChannels } from "@/lib/pusher/channels"
import { GUIDE_AUDIT_ENTITY, GUIDE_INTEGRATION_ID, GUIDE_MESSAGES, GUIDES_UPDATED_EVENT } from "../constants"
import { GUIDE_ROUTES, isGuideRoutePattern } from "../catalog/routes"
import { guideTargetById, targetAppliesTo, targetsForRoute } from "../catalog/targets"
import type { GuideContent } from "../schemas"
import type { GuideDetailDto, GuideRouteOptionDto, GuideSummaryDto, GuideTargetOptionDto, GuideVersionDto } from "../types"
import { contentDigest, guideDetail, guideLog, guideSummary, normalizeContent, publisherNames, sameContent, versionFull } from "./guide-mappers"

/**
 * Integração "Guias" (ZC-24): recurso GLOBAL, sem empresa. Um guia por rota; o rascunho fica no guia e cada
 * publicação gera uma versão imutável que vira a ativa. "Tornar ativa" reativa uma versão do histórico (não cria
 * outra). Toda mutação manda a `rev` lida: a corrida recebe 409 `VERSION_CONFLICT`. Auditoria (com a origem: pessoa,
 * assistente ou MCP, pelo principal da requisição) e o evento do card só depois de gravar.
 */

export type GuideActor = Pick<AuthContext, "userId" | "authId">

const isDuplicateKey = (error: unknown) => (error as { code?: unknown } | null)?.code === 11000
const conflict = () => new DomainError(409, GUIDE_MESSAGES.conflict, "VERSION_CONFLICT")
const notFound = () => new DomainError(404, GUIDE_MESSAGES.notFound, "NOT_FOUND")

async function loadGuide(id: string): Promise<IGuide> {
    if (!Types.ObjectId.isValid(id)) throw notFound()
    const guide = await Guide.findById(id).lean<IGuide>()
    if (!guide) throw notFound()
    return guide
}

async function audit(actor: GuideActor, guideId: string, acao: AcaoAuditoria, antes: Record<string, unknown>, depois: Record<string, unknown>) {
    await recordAudit({ userId: actor.userId, authId: actor.authId, entidade: GUIDE_AUDIT_ENTITY, entidadeId: guideId, acao, antes, depois })
}

async function notify(guideId: string) {
    try {
        await publishToChannels([integrationChannel(GUIDE_INTEGRATION_ID)], GUIDES_UPDATED_EVENT, { guideId })
    } catch (error) {
        guideLog().warn({ err: error, guideId }, "[guides] Falha ao avisar a mudança em tempo real")
    }
}

/** Elementos e destinos do conteúdo valem para a rota do guia (o schema já garante que existem no catálogo). */
export function assertContentFitsRoute(rota: string, content: GuideContent): void {
    const wrong = content.passos.flatMap((step) => step.alvos.filter((id) => !targetAppliesTo(guideTargetById(id)!, rota)))
    if (wrong.length) {
        const names = [...new Set(wrong)].map((id) => guideTargetById(id)?.caminho ?? id)
        throw new DomainError(400, `Estes elementos não estão nesta tela: ${names.join("; ")}`, "GUIDE_TARGET_OUTSIDE_ROUTE")
    }
}

async function activeVersionContent(guide: IGuide): Promise<GuideContent | null> {
    if (guide.versaoAtiva == null) return null
    const record = await GuideVersion.findOne({ guideId: guide._id, versao: guide.versaoAtiva }).lean()
    return record ? normalizeContent(record.conteudo, { guideId: String(guide._id), versao: record.versao }) : null
}

function assertEditable(guide: IGuide, rev: number) {
    if (guide.arquivado) throw new DomainError(409, GUIDE_MESSAGES.archived, "GUIDE_ARCHIVED")
    if (guide.rev !== rev) throw conflict()
}

// ---- Leitura ----

export async function listGuides(situacao: "ativos" | "inativos" | "arquivados" | "todos" = "todos"): Promise<GuideSummaryDto[]> {
    await dbConnect()
    const filter = situacao === "arquivados" ? { arquivado: true } : situacao === "ativos" ? { arquivado: false, ativo: true } : situacao === "inativos" ? { arquivado: false, ativo: false } : {}
    const guides = await Guide.find(filter).sort({ rota: 1 }).limit(500).lean<IGuide[]>()
    const pairs = guides.filter((guide) => guide.versaoAtiva != null).map((guide) => ({ guideId: guide._id, versao: guide.versaoAtiva }))
    const actives = pairs.length ? await GuideVersion.find({ $or: pairs }).lean() : []
    const byGuide = new Map(actives.map((version) => [String(version.guideId), version]))
    const names = await publisherNames(actives.map((version) => version.publicadoPor))
    return guides.map((guide) => guideSummary(guide, byGuide.get(String(guide._id)) ?? null, names))
}

export async function getGuideDetail(id: string): Promise<GuideDetailDto> {
    await dbConnect()
    const guide = await loadGuide(id)
    const versions = await GuideVersion.find({ guideId: guide._id }).sort({ versao: -1 }).limit(200).lean()
    const names = await publisherNames(versions.map((version) => version.publicadoPor))
    return guideDetail(guide, versions, names)
}

export async function getGuideVersion(id: string, versao: number): Promise<GuideVersionDto | null> {
    await dbConnect()
    const guide = await loadGuide(id)
    const record = await GuideVersion.findOne({ guideId: guide._id, versao }).lean()
    if (!record) return null
    return versionFull(record, await publisherNames([record.publicadoPor]))
}

export async function listGuideRoutes(): Promise<GuideRouteOptionDto[]> {
    await dbConnect()
    const guides = await Guide.find({ arquivado: false }).select({ rota: 1 }).lean<Pick<IGuide, "_id" | "rota">[]>()
    const byRoute = new Map(guides.map((guide) => [guide.rota, String(guide._id)]))
    return GUIDE_ROUTES.map((route) => ({ padrao: route.padrao, titulo: route.titulo, escopo: route.escopo, guiaId: byRoute.get(route.padrao) ?? null }))
}

export function listGuideTargets(rota: string): GuideTargetOptionDto[] {
    if (!isGuideRoutePattern(rota)) throw new DomainError(400, GUIDE_MESSAGES.invalidRoute, "VALIDATION_ERROR")
    return targetsForRoute(rota).map((target) => ({ id: target.id, caminho: target.caminho, rota: target.rota, abridor: target.abridor ?? null }))
}

// ---- Escrita ----

export function initialGuideContent(titulo: string): GuideContent {
    return { titulo, passos: [{ id: randomUUID(), titulo: "Boas-vindas", texto: "Oi! Vou te mostrar rapidinho o que tem nesta tela.", alvos: [], pularSemAlvo: false, acoes: [] }] }
}

/** Cria o guia da rota (inativo, com rascunho inicial). Rota que já tem guia (não arquivado) → 409. */
export async function createGuide(input: { rota: string; titulo: string }, actor: GuideActor): Promise<{ id: string; rev: number }> {
    await dbConnect()
    if (!isGuideRoutePattern(input.rota)) throw new DomainError(400, GUIDE_MESSAGES.invalidRoute, "VALIDATION_ERROR")
    let created: IGuide
    try {
        const doc = await Guide.create({ rota: input.rota, rascunho: initialGuideContent(input.titulo), rascunhoPor: actor.userId, rascunhoEm: new Date(), criadoPor: actor.userId })
        created = doc.toObject() as IGuide
    } catch (error) {
        if (isDuplicateKey(error)) throw new DomainError(409, GUIDE_MESSAGES.routeTaken, "GUIDE_ROUTE_TAKEN")
        throw error
    }
    const id = String(created._id)
    await audit(actor, id, "CRIAR", {}, { rota: input.rota, titulo: input.titulo })
    guideLog().info({ by: actor.userId, guideId: id, rota: input.rota }, "[guides] Guia criado")
    await notify(id)
    return { id, rev: created.rev }
}

/** Salva o rascunho (nunca mexe na vigente). Igual à vigente → rascunho volta a `null`. */
export async function saveGuideDraft(id: string, input: { rev: number; conteudo: GuideContent }, actor: GuideActor): Promise<{ rev: number }> {
    await dbConnect()
    const guide = await loadGuide(id)
    assertEditable(guide, input.rev)
    assertContentFitsRoute(guide.rota, input.conteudo)
    const vigente = await activeVersionContent(guide)
    const draft = vigente && sameContent(vigente, input.conteudo) ? null : input.conteudo
    const updated = await Guide.findOneAndUpdate(
        { _id: guide._id, rev: input.rev },
        { $set: { rascunho: draft, rascunhoPor: draft ? actor.userId : null, rascunhoEm: draft ? new Date() : null }, $inc: { rev: 1 } },
        { new: true },
    ).lean<IGuide>()
    if (!updated) throw conflict()
    await audit(actor, id, "ATUALIZAR", contentDigest(normalizeContent(guide.rascunho, {}) ?? vigente), { rascunho: contentDigest(draft ?? vigente) })
    await notify(id)
    return { rev: updated.rev }
}

/** Desfazer: o rascunho volta para a vigente (o histórico não muda). */
export async function discardGuideDraft(id: string, rev: number, actor: GuideActor): Promise<{ rev: number }> {
    await dbConnect()
    const guide = await loadGuide(id)
    assertEditable(guide, rev)
    if (guide.versaoAtiva == null) throw new DomainError(400, "Sem versão publicada para voltar. Edite o rascunho.", "GUIDE_NOT_PUBLISHED")
    const updated = await Guide.findOneAndUpdate({ _id: guide._id, rev }, { $set: { rascunho: null, rascunhoPor: null, rascunhoEm: null }, $inc: { rev: 1 } }, { new: true }).lean<IGuide>()
    if (!updated) throw conflict()
    await audit(actor, id, "ATUALIZAR", { rascunho: contentDigest(normalizeContent(guide.rascunho, {})) }, { rascunho: "descartado", versaoAtiva: guide.versaoAtiva })
    await notify(id)
    return { rev: updated.rev }
}

/**
 * Publica o rascunho (ou o conteúdo enviado) como versão nova, que passa a ser a ativa. A primeira publicação ativa o
 * guia. 400 sem mudança; 409 em corrida (rev ou índice único da versão). Nunca altera uma versão já publicada.
 */
export async function publishGuide(id: string, input: { rev: number; notas: string; reexibir: boolean; conteudo?: GuideContent }, actor: GuideActor): Promise<{ versao: number; rev: number }> {
    await dbConnect()
    const guide = await loadGuide(id)
    assertEditable(guide, input.rev)
    const vigente = await activeVersionContent(guide)
    const content = input.conteudo ?? normalizeContent(guide.rascunho, { guideId: id })
    if (!content || (vigente && sameContent(vigente, content))) throw new DomainError(400, GUIDE_MESSAGES.unchanged, "GUIDE_UNCHANGED")
    assertContentFitsRoute(guide.rota, content)
    const versao = guide.ultimaVersao + 1
    const firstPublish = guide.versaoAtiva == null
    const claimed = await Guide.findOneAndUpdate(
        { _id: guide._id, rev: input.rev },
        {
            $set: { ultimaVersao: versao, versaoAtiva: versao, rascunho: null, rascunhoPor: null, rascunhoEm: null, alvosAusentes: [], ...(firstPublish ? { ativo: true } : {}) },
            $inc: { rev: 1 },
        },
        { new: true },
    ).lean<IGuide>()
    if (!claimed) throw conflict()
    try {
        await GuideVersion.create({ guideId: guide._id, versao, conteudo: content, notas: input.notas, reexibir: input.reexibir, publicadoPor: actor.userId, publicadoEm: new Date() })
    } catch (error) {
        // Devolve o guia ao estado lido: a versão não foi gravada.
        await Guide.updateOne(
            { _id: guide._id, rev: claimed.rev },
            { $set: { ultimaVersao: guide.ultimaVersao, versaoAtiva: guide.versaoAtiva, rascunho: guide.rascunho, rascunhoPor: guide.rascunhoPor, rascunhoEm: guide.rascunhoEm, alvosAusentes: guide.alvosAusentes, ativo: guide.ativo }, $inc: { rev: 1 } },
        ).catch(() => undefined)
        if (isDuplicateKey(error)) throw conflict()
        throw error
    }
    await audit(actor, id, "PUBLICAR", { versaoAtiva: guide.versaoAtiva, ...contentDigest(vigente) }, { versao, notas: input.notas, reexibir: input.reexibir, ...contentDigest(content) })
    guideLog().info({ by: actor.userId, guideId: id, versao }, "[guides] Nova versão do guia publicada")
    await notify(id)
    return { versao, rev: claimed.rev }
}

/** Tornar ativa: reativa uma versão do histórico (sem criar outra). Não reexibe o guia para quem já viu. */
export async function activateGuideVersion(id: string, versao: number, rev: number, actor: GuideActor): Promise<{ versao: number; rev: number }> {
    await dbConnect()
    const guide = await loadGuide(id)
    assertEditable(guide, rev)
    if (guide.versaoAtiva === versao) throw new DomainError(400, "Esta já é a versão vigente.", "GUIDE_UNCHANGED")
    const exists = await GuideVersion.exists({ guideId: guide._id, versao })
    if (!exists) throw new DomainError(404, GUIDE_MESSAGES.versionNotFound, "NOT_FOUND")
    const updated = await Guide.findOneAndUpdate({ _id: guide._id, rev }, { $set: { versaoAtiva: versao }, $inc: { rev: 1 } }, { new: true }).lean<IGuide>()
    if (!updated) throw conflict()
    await audit(actor, id, "ATIVAR_VERSAO", { versaoAtiva: guide.versaoAtiva }, { versaoAtiva: versao })
    guideLog().info({ by: actor.userId, guideId: id, de: guide.versaoAtiva, para: versao }, "[guides] Versão ativa trocada")
    await notify(id)
    return { versao, rev: updated.rev }
}

/** Ativar/desativar e arquivar/desarquivar. Arquivar desativa e libera a rota; desarquivar com a rota ocupada → 409. */
export async function setGuideStatus(id: string, input: { rev: number; ativo?: boolean; arquivado?: boolean }, actor: GuideActor): Promise<{ rev: number }> {
    await dbConnect()
    const guide = await loadGuide(id)
    if (guide.rev !== input.rev) throw conflict()
    const set: Partial<Pick<IGuide, "ativo" | "arquivado">> = {}
    let acao: AcaoAuditoria = "ATUALIZAR"
    if (input.arquivado !== undefined && input.arquivado !== guide.arquivado) {
        set.arquivado = input.arquivado
        set.ativo = false
        acao = input.arquivado ? "ARQUIVAR" : "RESTAURAR"
    } else if (input.ativo !== undefined && input.ativo !== guide.ativo) {
        if (guide.arquivado) throw new DomainError(409, GUIDE_MESSAGES.archived, "GUIDE_ARCHIVED")
        if (input.ativo && guide.versaoAtiva == null) throw new DomainError(400, GUIDE_MESSAGES.notPublished, "GUIDE_NOT_PUBLISHED")
        set.ativo = input.ativo
        acao = input.ativo ? "ATIVAR" : "DESATIVAR"
    } else {
        return { rev: guide.rev }
    }
    let updated: IGuide | null
    try {
        updated = await Guide.findOneAndUpdate({ _id: guide._id, rev: input.rev }, { $set: set, $inc: { rev: 1 } }, { new: true }).lean<IGuide>()
    } catch (error) {
        if (isDuplicateKey(error)) throw new DomainError(409, GUIDE_MESSAGES.routeTaken, "GUIDE_ROUTE_TAKEN")
        throw error
    }
    if (!updated) throw conflict()
    await audit(actor, id, acao, { ativo: guide.ativo, arquivado: guide.arquivado }, { ativo: updated.ativo, arquivado: updated.arquivado })
    await notify(id)
    return { rev: updated.rev }
}
