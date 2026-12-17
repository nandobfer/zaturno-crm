import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Branch } from "@/lib/db/models/Branch"
import { AudiencePreset, type IAudiencePreset } from "@/lib/db/models/AudiencePreset"
import { recordAudit } from "@/lib/audit/record"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { createAuditContext } from "@/lib/db/plugins/audit.plugin"
import { loggerFor } from "@/lib/logger"
import { companyBranchChannel, publishCompanyEvent } from "@/lib/pusher/channels"
import { presetFiltersSchema, type PresetFiltersInput, type SegmentInput } from "@/features/campaigns/schemas"
import { evaluatePrepared, prepareAudience, revenueStatus, withClientFieldMatches } from "@/features/campaigns/services/audience-service"
import { normalizeSegmentClientFields } from "@/features/campaigns/services/segment-client-fields"
import { todayBrasilia, withResolvedDates } from "@/features/campaigns/utils/purchase-period"
import { getPurchaseRules, usesRiskBand } from "@/features/clients/services/purchase-status-service"
import { companyHasSentQuote } from "@/features/unclosed-quotes/services/unclosed-quotes-service"
import { AUDIENCE_PRESETS_EVENT, AUDIENCE_PRESETS_MAX, DEFAULT_AUDIENCE_PRESETS, audiencePresetKey } from "../constants"
import type { AudiencePresetData, ReadyAudiencesInput } from "../schemas"
import type { AudiencePresetDto, ReadyAudienceDto } from "../types"

/**
 * Públicos prontos da empresa (Configurações › Públicos prontos, #197). Os cinco padrão são criados na
 * primeira leitura (idempotente, por `padrao`); a empresa edita, desativa e reordena todos. Aplicar um
 * público na campanha copia os filtros (com o período relativo resolvido no dia): editar ou desativar o
 * público não muda campanhas que já o usaram.
 */

const notFound = () => new DomainError(404, "Público pronto não encontrado")
const duplicate = () => new DomainError(409, "Já existe um público pronto com este nome.", "AUDIENCE_PRESET_DUPLICATE")

/** Filtros gravados → schema (filtro inválido some; nada válido = sem filtros). */
function filtersOf(raw: unknown): PresetFiltersInput {
    const parsed = presetFiltersSchema.safeParse(raw ?? {})
    return parsed.success ? parsed.data : {}
}

export const toAudiencePresetDto = (item: IAudiencePreset): AudiencePresetDto => ({
    id: String(item._id),
    nome: item.nome,
    descricao: item.descricao ?? "",
    icone: item.icone,
    filtros: filtersOf(item.filtros),
    ativo: item.ativo !== false,
    padrao: Boolean(item.padrao),
})

/** Cria os públicos padrão que faltam (não recria o que a empresa renomeou: a chave é `padrao`). */
export async function ensureDefaultAudiencePresets(companyId: string): Promise<void> {
    await dbConnect()
    const existing = new Set((await AudiencePreset.find({ companyId, padrao: { $ne: null } }).select("padrao").lean()).map((item) => item.padrao))
    const absent = DEFAULT_AUDIENCE_PRESETS.filter((item) => !existing.has(item.padrao))
    if (!absent.length) return
    // Empresa que já tem públicos (e talvez os reordenou): o padrão novo entra no fim, sem mexer na ordem dela.
    const last = existing.size ? await AudiencePreset.findOne({ companyId }).sort({ ordem: -1 }).select("ordem").lean() : null
    const first = last ? (last.ordem ?? 0) + 1 : 0
    const missing = absent.map((item, index) => ({ ...item, ordem: first + index }))
    for (const item of missing) {
        try {
            await AudiencePreset.updateOne(
                { companyId: new Types.ObjectId(companyId), padrao: item.padrao },
                { $setOnInsert: { nome: item.nome, chave: audiencePresetKey(item.nome), descricao: item.descricao, icone: item.icone, filtros: item.filtros, ativo: true, ordem: item.ordem, createdBy: "system", createdAt: new Date() } },
                { upsert: true },
            )
        } catch (error) {
            // Corrida entre duas leituras ou nome já usado por um público da empresa: segue sem o padrão.
            if ((error as { code?: number }).code !== 11000) throw error
        }
    }
}

async function listStored(companyId: string): Promise<IAudiencePreset[]> {
    await ensureDefaultAudiencePresets(companyId)
    return (await AudiencePreset.find({ companyId }).sort({ ordem: 1, createdAt: 1 }).lean()) as IAudiencePreset[]
}

export async function listAudiencePresets(ctx: CompanyContext): Promise<AudiencePresetDto[]> {
    return (await listStored(ctx.companyId)).map(toAudiencePresetDto)
}

async function notify(ctx: CompanyContext, presetId: string) {
    const branches = await Branch.find({ companyId: ctx.companyId }).select("_id").lean()
    await publishCompanyEvent({
        companyId: ctx.companyId,
        filialId: null,
        event: AUDIENCE_PRESETS_EVENT,
        payload: { presetId },
        extraChannels: branches.map((branch) => companyBranchChannel(ctx.companyId, String(branch._id))),
    })
}

/** Campos do cliente validados e na grafia da definição (ZC-87), como na campanha; sem eles, a chave some. */
async function withClientFields(companyId: string, filtros: AudiencePresetData["filtros"]): Promise<AudiencePresetData["filtros"]> {
    const { camposCliente, ...rest } = filtros
    const normalized = await normalizeSegmentClientFields(companyId, camposCliente)
    return normalized ? { ...rest, camposCliente: normalized } : rest
}

const auditView = (item: Pick<IAudiencePreset, "nome" | "descricao" | "icone" | "filtros" | "ativo">) => ({ nome: item.nome, descricao: item.descricao, icone: item.icone, filtros: item.filtros, ativo: item.ativo })

export async function createAudiencePreset(ctx: CompanyContext, input: AudiencePresetData): Promise<AudiencePresetDto> {
    await ensureDefaultAudiencePresets(ctx.companyId)
    const chave = audiencePresetKey(input.nome)
    if (await AudiencePreset.exists({ companyId: ctx.companyId, chave })) throw duplicate()
    if ((await AudiencePreset.countDocuments({ companyId: ctx.companyId })) >= AUDIENCE_PRESETS_MAX) throw new DomainError(409, `Limite de ${AUDIENCE_PRESETS_MAX} públicos prontos: desative ou edite um existente.`, "AUDIENCE_PRESET_LIMIT")
    const last = await AudiencePreset.findOne({ companyId: ctx.companyId }).sort({ ordem: -1 }).select("ordem").lean()
    const filtros = await withClientFields(ctx.companyId, input.filtros)
    const item = new AudiencePreset({ companyId: ctx.companyId, nome: input.nome, chave, descricao: input.descricao, icone: input.icone, filtros, ativo: input.ativo, ordem: (last?.ordem ?? 0) + 1, padrao: null })
    item.set("_auditContext", createAuditContext(ctx.auth.authId))
    try {
        await item.save()
    } catch (error) {
        if ((error as { code?: number }).code === 11000) throw duplicate()
        throw error
    }
    await recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade: "PublicoPronto", entidadeId: String(item._id), acao: "CRIAR", depois: auditView(item) })
    loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId }).info({ presetId: String(item._id) }, "[audience-presets] Público pronto criado")
    await notify(ctx, String(item._id))
    return toAudiencePresetDto(item.toObject() as IAudiencePreset)
}

export async function updateAudiencePreset(ctx: CompanyContext, id: string, input: Partial<AudiencePresetData>): Promise<AudiencePresetDto> {
    if (!Types.ObjectId.isValid(id)) throw notFound()
    await dbConnect()
    const current = (await AudiencePreset.findOne({ _id: id, companyId: ctx.companyId }).lean()) as IAudiencePreset | null
    if (!current) throw notFound()
    const $set: Record<string, unknown> = {}
    if (input.nome !== undefined && input.nome !== current.nome) {
        const chave = audiencePresetKey(input.nome)
        if (await AudiencePreset.exists({ companyId: ctx.companyId, chave, _id: { $ne: current._id } })) throw duplicate()
        Object.assign($set, { nome: input.nome, chave })
    }
    if (input.descricao !== undefined && input.descricao !== current.descricao) $set.descricao = input.descricao
    if (input.icone !== undefined && input.icone !== current.icone) $set.icone = input.icone
    if (input.filtros !== undefined) {
        const filtros = await withClientFields(ctx.companyId, input.filtros)
        if (JSON.stringify(filtros) !== JSON.stringify(current.filtros)) $set.filtros = filtros
    }
    if (input.ativo !== undefined && input.ativo !== current.ativo) $set.ativo = input.ativo
    if (Object.keys($set).length === 0) return toAudiencePresetDto(current)
    let updated: IAudiencePreset | null
    try {
        updated = (await AudiencePreset.findOneAndUpdate({ _id: current._id, companyId: ctx.companyId }, { $set, _auditContext: createAuditContext(ctx.auth.authId) }, { returnDocument: "after" }).lean()) as IAudiencePreset | null
    } catch (error) {
        if ((error as { code?: number }).code === 11000) throw duplicate()
        throw error
    }
    if (!updated) throw notFound()
    await recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade: "PublicoPronto", entidadeId: id, acao: "ATUALIZAR", antes: auditView(current), depois: auditView(updated) })
    loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId }).info({ presetId: id, campos: Object.keys($set) }, "[audience-presets] Público pronto alterado")
    await notify(ctx, id)
    return toAudiencePresetDto(updated)
}

/** Nova ordem: a lista precisa ter exatamente os públicos da empresa. */
export async function reorderAudiencePresets(ctx: CompanyContext, ids: string[]): Promise<AudiencePresetDto[]> {
    const stored = await listStored(ctx.companyId)
    const expected = new Set(stored.map((item) => String(item._id)))
    if (ids.length !== expected.size || new Set(ids).size !== ids.length || ids.some((id) => !expected.has(id))) {
        throw new DomainError(409, "A lista de públicos prontos mudou: recarregue e tente de novo", "AUDIENCE_PRESETS_CHANGED")
    }
    await AudiencePreset.bulkWrite(ids.map((id, index) => ({ updateOne: { filter: { _id: new Types.ObjectId(id), companyId: new Types.ObjectId(ctx.companyId) }, update: { $set: { ordem: index } } } })))
    await recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade: "PublicoPronto", entidadeId: "ordem", acao: "ATUALIZAR", antes: { ordem: stored.map((item) => String(item._id)) }, depois: { ordem: ids } })
    await notify(ctx, "ordem")
    return listAudiencePresets(ctx)
}

export interface PresetAvailability {
    /** Alguma regra da situação de compra tem a faixa "Em risco". */
    faixaEmRisco: boolean
    historicoDisponivel: boolean
    faturamentoDisponivel: boolean
    classificadorAtivo: boolean
    carteiraRestrita: boolean
    /** A empresa já enviou alguma cotação: sem isso "Cotação não fechada" não tem o que trazer. */
    cotacaoEnviada: boolean
}

/** O público pronto só aparece na etapa quando todos os filtros dele valem na empresa (e para quem consulta). */
export function presetAvailable(filtros: PresetFiltersInput, availability: PresetAvailability): boolean {
    if (filtros.situacaoCompra?.includes("em_risco") && !availability.faixaEmRisco) return false
    if ((filtros.periodoCompra?.modo === "comprou_entre" || filtros.compraProdutos?.length) && !availability.historicoDisponivel) return false
    if (filtros.faturamento12m && !availability.faturamentoDisponivel) return false
    if (filtros.classificador && !availability.classificadorAtivo) return false
    if (filtros.carteira && availability.carteiraRestrita) return false
    if (filtros.cotacaoNaoFechada && !availability.cotacaoEnviada) return false
    return true
}

/** Filtros do público com o período relativo resolvido no dia (`today`, `yyyy-MM-dd`). */
export function resolvePresetFilters(filtros: PresetFiltersInput, today: string): SegmentInput["filtros"] {
    // Cotação não fechada: o atalho fica relativo na campanha (é resolvido a cada cálculo do público).
    return filtros.periodoCompra ? { ...filtros, periodoCompra: { ...withResolvedDates(filtros.periodoCompra, today), atalho: filtros.periodoCompra.atalho ?? null } } : filtros
}

/**
 * Públicos prontos ATIVOS e disponíveis para a campanha, na ordem da empresa, com a quantidade de clientes
 * que cada um traria hoje nas filiais e na lista da campanha. A base é carregada uma vez só.
 */
export async function readyAudiences(ctx: CompanyContext, input: ReadyAudiencesInput): Promise<ReadyAudienceDto[]> {
    const active = (await listStored(ctx.companyId)).filter((item) => item.ativo !== false)
    if (!active.length) return []
    const [prepared, rules, faturamento, cotacaoEnviada] = await Promise.all([prepareAudience(ctx, input.campanha), getPurchaseRules(ctx.companyId), revenueStatus(ctx.companyId), companyHasSentQuote(ctx.companyId)])
    const availability: PresetAvailability = {
        faixaEmRisco: usesRiskBand(rules),
        historicoDisponivel: prepared.historico.disponivel,
        faturamentoDisponivel: faturamento.disponivel,
        classificadorAtivo: Boolean(prepared.classificador),
        carteiraRestrita: prepared.carteiraRestrita,
        cotacaoEnviada,
    }
    const today = todayBrasilia()
    const cards = active.flatMap((item) => {
        const stored = filtersOf(item.filtros)
        return Object.keys(stored).length && presetAvailable(stored, availability) ? [{ item, filtros: resolvePresetFilters(stored, today) }] : []
    })
    // Campos do cliente (ZC-87): cada campo é lido uma vez para todos os cartões, sem reter os valores brutos.
    const base = await withClientFieldMatches(ctx, prepared, cards.map((card) => card.filtros))
    const result: ReadyAudienceDto[] = []
    for (const { item, filtros } of cards) {
        const audience = await evaluatePrepared(ctx, base, { filiais: input.filiais, lista: input.lista ?? null, filtros }, input.campanha)
        result.push({ id: String(item._id), nome: item.nome, descricao: item.descricao ?? "", icone: item.icone, filtros, clientes: audience.clientes })
    }
    return result
}
