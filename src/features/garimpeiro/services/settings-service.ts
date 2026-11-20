import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Campaign } from "@/lib/db/models/Campaign"
import { ClientPurchase } from "@/lib/db/models/ClientPurchase"
import { GarimpeiroSettings } from "@/lib/db/models/GarimpeiroSettings"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { AuthorizationError } from "@/lib/auth/errors"
import { recordAudit } from "@/lib/audit/record"
import { loggerFor } from "@/lib/logger"
import { availabilityOf, loadAiFeature } from "@/features/ai/server/settings"
import type { AiFeatureAvailability } from "@/features/ai/types"
import { GARIMPEIRO_GLOBAL_OFF_REASON, type AiFeatureId } from "@/features/ai/constants"
import { GARIMPEIRO_AUDIT_ENTITY, GARIMPEIRO_SETTINGS_EVENT } from "../constants"
import { missingMessage, missingToEnable } from "../engine/enable-rules"
import { windowStart } from "../engine/scoring"
import type { SettingsPatch } from "../schemas"
import type { GarimpeiroSettingsDto } from "../types"
import { publishGarimpeiroEvent } from "./catalog"
import { requestClassification } from "./classification-service"
import { loadGarimpeiro, type LoadedGarimpeiro } from "./settings-store"
import { recomputeAllPurchaseFacts } from "./purchase-store-service"
import { runAfterResponse } from "@/lib/after-response"

/**
 * Configurações › Agente Garimpeiro (`garimpeiro.configure` E todas as filiais). Cada aba grava a
 * sua seção (auditada com antes/depois); salvar com o Garimpeiro ligado reclassifica a base. Excluir
 * classe usada em campanhas em rascunho pede confirmação e tira o filtro delas.
 */

export async function assertCanConfigure(ctx: CompanyContext): Promise<void> {
    if (!ctx.can("garimpeiro.configure")) throw new AuthorizationError(403)
    const scope = await ctx.scope("garimpeiro.configure")
    const filial = scope.allowed ? scope.dimensions.filial : undefined
    if (!scope.allowed || (filial && filial.kind !== "global")) throw new DomainError(403, "Configurar o Garimpeiro exige acesso a todas as filiais da empresa", "GARIMPEIRO_SCOPE")
}

async function aiAvailability(feature: AiFeatureId): Promise<AiFeatureAvailability> {
    const { settings } = await loadAiFeature(feature)
    return availabilityOf(feature, settings as unknown as Parameters<typeof availabilityOf>[1])
}

/** Compras guardadas nos últimos 12 meses. */
export async function hasRecentPurchase(companyId: string, now: Date = new Date()): Promise<boolean> {
    await dbConnect()
    return Boolean(await ClientPurchase.exists({ companyId: new Types.ObjectId(companyId), data: { $gte: windowStart(now, 12) } }))
}

function toDto(loaded: LoadedGarimpeiro, comprasRecentes: boolean, ia: GarimpeiroSettingsDto["ia"]): GarimpeiroSettingsDto {
    return {
        // O interruptor da tela é o da empresa; `global` diz se ele vale (Integrações › IA).
        ativo: loaded.ativoEmpresa,
        global: loaded.ativoGlobal,
        config: { janelaMeses: loaded.janelaMeses, pesos: loaded.pesos, variedadeBase: loaded.variedadeBase, classes: loaded.classes, recompra: loaded.recompra },
        faltando: missingToEnable({ comprasUltimos12Meses: comprasRecentes, pesos: loaded.pesos, classes: loaded.classes.length }),
        execucao: { rodando: loaded.execucao.status === "rodando" || loaded.execucao.pendente, concluidaEm: loaded.execucao.concluidaEm?.toISOString() ?? null, falha: loaded.execucao.falha },
        classificadoEm: loaded.classificadoEm?.toISOString() ?? null,
        sugestaoIa: loaded.sugestaoIa
            ? { pesos: loaded.sugestaoIa.pesos as GarimpeiroSettingsDto["config"]["pesos"], notasMinimas: loaded.sugestaoIa.notasMinimas, justificativa: loaded.sugestaoIa.justificativa, em: new Date(loaded.sugestaoIa.em).toISOString() }
            : null,
        ia,
        updatedAt: loaded.updatedAt?.toISOString() ?? null,
    }
}

export async function getGarimpeiroSettings(ctx: CompanyContext): Promise<GarimpeiroSettingsDto> {
    await assertCanConfigure(ctx)
    const [loaded, recent, pesos, afins] = await Promise.all([
        loadGarimpeiro(ctx.companyId),
        hasRecentPurchase(ctx.companyId),
        aiAvailability("garimpeiro-weights"),
        aiAvailability("garimpeiro-affinities"),
    ])
    return toDto(loaded, recent, { pesos, afins })
}

async function publish(companyId: string) {
    await publishGarimpeiroEvent(companyId, GARIMPEIRO_SETTINGS_EVENT, {})
}

/** Classes que saem da configuração e as campanhas em rascunho que filtram por elas. */
async function removedClassesInDrafts(companyId: string, before: LoadedGarimpeiro, nextIds: ReadonlySet<string>) {
    const removed = before.classes.filter((item) => !nextIds.has(item.id))
    if (!removed.length) return { removed, campaigns: [] as Array<{ _id: Types.ObjectId; codigo: string }> }
    const campaigns = (await Campaign.find({ companyId: new Types.ObjectId(companyId), status: "rascunho", "segmento.filtros.garimpeiro.classes": { $in: removed.map((item) => item.id) } })
        .select("_id codigo")
        .lean()) as Array<{ _id: Types.ObjectId; codigo: string }>
    return { removed, campaigns }
}

export async function saveGarimpeiroSettings(ctx: CompanyContext, input: SettingsPatch): Promise<GarimpeiroSettingsDto> {
    await assertCanConfigure(ctx)
    const before = await loadGarimpeiro(ctx.companyId)
    const companyId = new Types.ObjectId(ctx.companyId)
    const $set: Record<string, unknown> = { updatedBy: ctx.auth.userId, updatedAt: new Date() }
    const antes: Record<string, unknown> = {}
    const depois: Record<string, unknown> = {}
    const track = (key: string, previous: unknown, next: unknown) => {
        if (JSON.stringify(previous) === JSON.stringify(next)) return
        antes[key] = previous
        depois[key] = next
    }
    if (input.sinais) {
        const pesos = input.sinais.pesos
        $set.janelaMeses = input.sinais.janelaMeses
        $set.pesos = pesos
        track("janelaMeses", before.janelaMeses, input.sinais.janelaMeses)
        track("pesos", before.pesos, pesos)
        if (input.sinais.variedadeBase) {
            $set.variedadeBase = input.sinais.variedadeBase
            track("variedadeBase", before.variedadeBase, input.sinais.variedadeBase)
        }
    }
    let cleaned: Array<{ _id: Types.ObjectId; codigo: string }> = []
    let removedIds: string[] = []
    if (input.classes) {
        const classes = input.classes.classes.map((item) => ({ _id: item.id && before.classes.some((current) => current.id === item.id) ? new Types.ObjectId(item.id) : new Types.ObjectId(), nome: item.nome, cor: item.cor, notaMin: item.notaMin }))
        const { removed, campaigns } = await removedClassesInDrafts(ctx.companyId, before, new Set(classes.map((item) => String(item._id))))
        if (campaigns.length && !input.confirmar) {
            const nomes = removed.map((item) => item.nome).join(", ")
            throw new DomainError(409, `${campaigns.length} ${campaigns.length === 1 ? "campanha em rascunho filtra" : "campanhas em rascunho filtram"} por ${nomes}. O filtro será removido delas.`, "CLASS_IN_USE", { campanhas: campaigns.length, classes: removed.map((item) => item.nome) })
        }
        cleaned = campaigns
        removedIds = removed.map((item) => item.id)
        $set.classes = classes
        track("classes", before.classes.map(({ nome, cor, notaMin }) => ({ nome, cor, notaMin })), classes.map(({ nome, cor, notaMin }) => ({ nome, cor, notaMin })))
    }
    if (input.recompra) {
        $set.recompra = input.recompra
        track("recompra", before.recompra, input.recompra)
    }
    // O selo "Sugerido pela IA" sai quando alguém salva pesos ou cortes.
    if (input.sinais || input.classes) $set.sugestaoIa = null
    await GarimpeiroSettings.updateOne({ companyId }, { $set })
    for (const campaign of cleaned) {
        await Campaign.updateOne({ _id: campaign._id, companyId, status: "rascunho" }, { $pull: { "segmento.filtros.garimpeiro.classes": { $in: removedIds } } })
        await recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade: "Campanha", entidadeId: String(campaign._id), acao: "ATUALIZAR", antes: { filtroClasses: removedIds }, depois: { filtroClasses: [], motivo: "Classe do Garimpeiro excluída" } })
    }
    if (Object.keys(depois).length) {
        await recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade: GARIMPEIRO_AUDIT_ENTITY, entidadeId: ctx.companyId, acao: "ATUALIZAR", antes, depois })
        loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId }).info({ secoes: Object.keys(depois) }, "[garimpeiro] Configuração alterada")
        // Mínimo de compras mudou: a frequência calculada pelo CRM é refeita antes.
        const minChanged = Boolean(input.recompra && input.recompra.minimoCompras !== before.recompra.minimoCompras)
        const before$ = minChanged ? { before: () => recomputeAllPurchaseFacts(ctx.companyId) } : {}
        if (before.ativo) await requestClassification(ctx.companyId, before$)
        else if (minChanged) runAfterResponse("garimpeiro-frequencia", () => recomputeAllPurchaseFacts(ctx.companyId))
    }
    await publish(ctx.companyId)
    return getGarimpeiroSettings(ctx)
}

/** Liga (pré-requisitos, 422 com o que falta) ou desliga. Ligar classifica a base em seguida. */
export async function toggleGarimpeiro(ctx: CompanyContext, input: { ativo: boolean }): Promise<GarimpeiroSettingsDto> {
    await assertCanConfigure(ctx)
    const before = await loadGarimpeiro(ctx.companyId)
    if (input.ativo === before.ativoEmpresa) return getGarimpeiroSettings(ctx)
    if (input.ativo) {
        if (!before.ativoGlobal) throw new DomainError(409, `${GARIMPEIRO_GLOBAL_OFF_REASON}. Peça a quem administra as integrações para ligá-lo.`, "GARIMPEIRO_GLOBAL_OFF")
        const missing = missingToEnable({ comprasUltimos12Meses: await hasRecentPurchase(ctx.companyId), pesos: before.pesos, classes: before.classes.length })
        if (missing.length) throw new DomainError(422, missingMessage(missing), "GARIMPEIRO_MISSING_REQUIREMENTS", { faltando: missing })
    }
    await GarimpeiroSettings.updateOne(
        { companyId: new Types.ObjectId(ctx.companyId) },
        { $set: { ativo: input.ativo, ...(input.ativo ? { ativadoEm: new Date() } : {}), updatedBy: ctx.auth.userId, updatedAt: new Date() } },
    )
    await recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade: GARIMPEIRO_AUDIT_ENTITY, entidadeId: ctx.companyId, acao: "ATUALIZAR", antes: { ativo: before.ativoEmpresa }, depois: { ativo: input.ativo } })
    loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId }).info({ ativo: input.ativo }, "[garimpeiro] Ligado/desligado")
    if (input.ativo) await requestClassification(ctx.companyId)
    await publish(ctx.companyId)
    return getGarimpeiroSettings(ctx)
}
