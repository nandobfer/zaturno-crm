import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { GarimpeiroSettings, type IGarimpeiroSettings } from "@/lib/db/models/GarimpeiroSettings"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { AuthorizationError } from "@/lib/auth/errors"
import { recordAudit } from "@/lib/audit/record"
import { loggerFor } from "@/lib/logger"
import { isGarimpeiroGlobalOn, loadAiFeature } from "@/features/ai/server/settings"
import { isProgressColumn, type FunnelBoardDto } from "@/features/funnel/board"
import { getFunnelBoard } from "@/features/funnel/services/funnel-board-service"
import { isCompanyMember } from "@/features/users/services/company-members"
import { searchEnginesReadiness } from "@/lib/web-search/readiness"
import { searchEngineList } from "@/lib/web-search/registry"
import { GARIMPEIRO_AUDIT_ENTITY, GARIMPEIRO_GLOBAL_OFF_REASON, GARIMPEIRO_SETTINGS_EVENT } from "../constants"
import type { CriterionInput, CriterionPatch, GarimpeiroSettingsPatch } from "../schemas"
import type { GarimpeiroCriterionDto, GarimpeiroSettingsDto } from "../types"
import { missingToEnable, pendencyMessage, totalScore } from "../utils/requirements"
import { publishGarimpeiroEvent } from "./events"
import { garimpeiroPlanAvailability } from "./plan"
import { loadGarimpeiroSettings } from "./settings-store"

/**
 * Configurações › Agente Garimpeiro (ZC-50). Ver: `garimpeiro.view`. Configurar: `garimpeiro.configure` E todas as
 * filiais. Toda gravação é auditada (antes/depois) e avisa a empresa em tempo real. Ligar/salvar vale a partir do
 * próximo ciclo do agendamento.
 */

export function assertCanView(ctx: CompanyContext): void {
    if (!ctx.can("garimpeiro.view")) throw new AuthorizationError(403)
}

export async function assertCanConfigure(ctx: CompanyContext): Promise<void> {
    if (!ctx.can("garimpeiro.configure")) throw new AuthorizationError(403)
    const scope = await ctx.scope("garimpeiro.view")
    const filial = scope.allowed ? scope.dimensions.filial : undefined
    if (!scope.allowed || (filial && filial.kind !== "global")) throw new DomainError(403, "Configurar o Agente Garimpeiro exige acesso a todas as filiais da empresa", "GARIMPEIRO_SCOPE")
}

export const isTargetColumnValid = (board: FunnelBoardDto, key: string | null): boolean => Boolean(key) && isProgressColumn(board, key!)

const criterionDto = (item: IGarimpeiroSettings["criterios"][number]): GarimpeiroCriterionDto => ({
    id: String(item._id),
    nome: item.nome,
    descricao: item.descricao ?? "",
    peso: item.peso,
    arquivado: item.arquivado,
    usado: Boolean(item.usadoEm),
})

/** Estado efetivo usado pela tela, pelo interruptor e pela checagem inicial do turno (ponto único). */
export async function garimpeiroState(companyId: string, settings?: IGarimpeiroSettings) {
    const loaded = settings ?? (await loadGarimpeiroSettings(companyId))
    const [global, board, plano, feature] = await Promise.all([isGarimpeiroGlobalOn(), getFunnelBoard(companyId), garimpeiroPlanAvailability(companyId), loadAiFeature("garimpeiro")])
    // Lista de motores (principal + reservas, ZC-85): basta um que possa funcionar.
    const motores = await searchEnginesReadiness(searchEngineList(feature.settings))
    const motorConfigurado = motores.algumPronto
    const ativos = loaded.criterios.filter((item) => !item.arquivado)
    const totalPossivel = totalScore(loaded.criterios)
    const colunaValida = isTargetColumnValid(board, loaded.colunaDestino)
    const pendencias = missingToEnable({
        global,
        plano,
        criteriosAtivos: ativos.length,
        totalPossivel,
        pontuacaoMinima: loaded.pontuacaoMinima,
        colunaValida,
        colunaDestino: loaded.colunaDestino,
        motorConfigurado,
        motoresFaltando: motores.faltando.map((item) => item.label),
    })
    return { settings: loaded, global, board, plano, ativos, totalPossivel, colunaValida, motorConfigurado, motoresBusca: motores.motores, pendencias }
}

async function toDto(companyId: string, state: Awaited<ReturnType<typeof garimpeiroState>>): Promise<GarimpeiroSettingsDto> {
    const { settings, board } = state
    const responsavelId = settings.responsavelId ? String(settings.responsavelId) : null
    const responsavelInvalido = responsavelId ? !(await isCompanyMember(companyId, responsavelId)) : false
    const moveColumn = settings.desqualificacao.acao === "mover" ? settings.desqualificacao.coluna : null
    const desqualificacaoAviso = settings.desqualificacao.acao === "mover" && !isTargetColumnValid(board, moveColumn) ? "A coluna escolhida para \"Mover\" não existe mais: a desqualificação vale como \"Manter na coluna atual\" até você escolher outra." : null
    return {
        ativo: settings.ativo,
        global: state.global,
        plano: state.plano,
        criterios: settings.criterios.map(criterionDto),
        totalPossivel: state.totalPossivel,
        ativos: state.ativos.length,
        pontuacaoMinima: settings.pontuacaoMinima,
        colunaDestino: settings.colunaDestino,
        responsavelId,
        responsavelInvalido,
        desqualificacao: settings.desqualificacao,
        desqualificacaoAviso,
        motoresBusca: state.motoresBusca.map((item) => ({ id: item.id, label: item.label, pronto: item.pronto })),
        pendencias: state.pendencias,
        ultimaExecucaoEm: settings.ultimaExecucaoEm?.toISOString() ?? null,
        updatedAt: settings.updatedAt?.toISOString() ?? null,
    }
}

export async function getGarimpeiroSettings(ctx: CompanyContext): Promise<GarimpeiroSettingsDto> {
    assertCanView(ctx)
    return toDto(ctx.companyId, await garimpeiroState(ctx.companyId))
}

async function audit(ctx: CompanyContext, antes: Record<string, unknown>, depois: Record<string, unknown>, evento: string) {
    await recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade: GARIMPEIRO_AUDIT_ENTITY, entidadeId: ctx.companyId, acao: "ATUALIZAR", antes, depois: { ...depois, evento } })
    loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId, module: "garimpeiro" }).info({ evento }, "[garimpeiro] Configuração alterada")
}

async function persist(ctx: CompanyContext, $set: Record<string, unknown>): Promise<void> {
    await GarimpeiroSettings.updateOne({ companyId: new Types.ObjectId(ctx.companyId) }, { $set: { ...$set, updatedBy: ctx.auth.userId, updatedAt: new Date() }, $inc: { versao: 1 } })
}

async function afterChange(ctx: CompanyContext): Promise<GarimpeiroSettingsDto> {
    await publishGarimpeiroEvent(ctx.companyId, GARIMPEIRO_SETTINGS_EVENT, {})
    return toDto(ctx.companyId, await garimpeiroState(ctx.companyId))
}

export async function saveGarimpeiroSettings(ctx: CompanyContext, input: GarimpeiroSettingsPatch): Promise<GarimpeiroSettingsDto> {
    await assertCanConfigure(ctx)
    await dbConnect()
    const before = await loadGarimpeiroSettings(ctx.companyId)
    const board = await getFunnelBoard(ctx.companyId)
    const $set: Record<string, unknown> = {}
    const antes: Record<string, unknown> = {}
    const depois: Record<string, unknown> = {}
    const track = (key: string, previous: unknown, next: unknown) => {
        if (JSON.stringify(previous) === JSON.stringify(next)) return
        $set[key] = next
        antes[key] = previous
        depois[key] = next
    }
    if (input.pontuacaoMinima !== undefined) track("pontuacaoMinima", before.pontuacaoMinima, input.pontuacaoMinima)
    if (input.colunaDestino !== undefined) {
        if (input.colunaDestino && !isTargetColumnValid(board, input.colunaDestino)) throw new DomainError(422, "Escolha uma coluna de andamento do funil (Venda, Perdido e Opt-out não recebem lead garimpado)", "INVALID_TARGET_COLUMN")
        track("colunaDestino", before.colunaDestino, input.colunaDestino)
    }
    if (input.responsavelId !== undefined) {
        if (input.responsavelId && !(await isCompanyMember(ctx.companyId, input.responsavelId))) throw new DomainError(400, "O responsável escolhido não tem acesso a esta empresa", "INVALID_ASSIGNEE")
        track("responsavelId", before.responsavelId ? String(before.responsavelId) : null, input.responsavelId)
        if ("responsavelId" in $set) $set.responsavelId = input.responsavelId ? new Types.ObjectId(input.responsavelId) : null
    }
    if (input.desqualificacao) {
        const next = { acao: input.desqualificacao.acao, coluna: input.desqualificacao.acao === "mover" ? input.desqualificacao.coluna : null }
        if (next.acao === "mover" && !isTargetColumnValid(board, next.coluna)) throw new DomainError(422, "Escolha uma coluna de andamento do funil para \"Mover\"", "INVALID_DISQUALIFY_COLUMN")
        track("desqualificacao", before.desqualificacao, next)
    }
    if (Object.keys($set).length) {
        await persist(ctx, $set)
        await audit(ctx, antes, depois, "salvar")
    }
    return afterChange(ctx)
}

/** Liga (pré-requisitos, 422 com o que falta) ou desliga. A próxima execução vale a partir do próximo ciclo. */
export async function toggleGarimpeiro(ctx: CompanyContext, input: { ativo: boolean }): Promise<GarimpeiroSettingsDto> {
    await assertCanConfigure(ctx)
    const state = await garimpeiroState(ctx.companyId)
    if (input.ativo === state.settings.ativo) return toDto(ctx.companyId, state)
    if (input.ativo) {
        if (!state.global) throw new DomainError(409, `${GARIMPEIRO_GLOBAL_OFF_REASON}. Peça a quem administra as integrações para ligá-lo.`, "GARIMPEIRO_GLOBAL_OFF", { faltando: state.pendencias })
        if (state.pendencias.length) throw new DomainError(422, pendencyMessage(state.pendencias), "GARIMPEIRO_MISSING_REQUIREMENTS", { faltando: state.pendencias })
    }
    await persist(ctx, { ativo: input.ativo, ...(input.ativo ? { ativadoEm: new Date() } : {}) })
    await audit(ctx, { ativo: state.settings.ativo }, { ativo: input.ativo }, input.ativo ? "ligar" : "desligar")
    return afterChange(ctx)
}

// ── Critérios ───────────────────────────────────────────────────────────────────

function findCriterion(settings: IGarimpeiroSettings, criterionId: string) {
    const found = settings.criterios.find((item) => String(item._id) === criterionId)
    if (!found) throw new DomainError(404, "Critério não encontrado", "CRITERION_NOT_FOUND")
    return found
}

export async function createCriterion(ctx: CompanyContext, input: CriterionInput): Promise<GarimpeiroSettingsDto> {
    await assertCanConfigure(ctx)
    await loadGarimpeiroSettings(ctx.companyId)
    const criterio = { _id: new Types.ObjectId(), nome: input.nome, descricao: input.descricao ?? "", peso: input.peso, arquivado: false, usadoEm: null }
    await GarimpeiroSettings.updateOne(
        { companyId: new Types.ObjectId(ctx.companyId) },
        { $push: { criterios: criterio }, $set: { updatedBy: ctx.auth.userId, updatedAt: new Date() }, $inc: { versao: 1 } },
    )
    await audit(ctx, {}, { criterio: { id: String(criterio._id), nome: criterio.nome, peso: criterio.peso } }, "criar critério")
    return afterChange(ctx)
}

export async function updateCriterion(ctx: CompanyContext, criterionId: string, input: CriterionPatch): Promise<GarimpeiroSettingsDto> {
    await assertCanConfigure(ctx)
    const settings = await loadGarimpeiroSettings(ctx.companyId)
    const current = findCriterion(settings, criterionId)
    const next = { nome: input.nome ?? current.nome, descricao: input.descricao ?? current.descricao, peso: input.peso ?? current.peso, arquivado: input.arquivado ?? current.arquivado }
    const before = { nome: current.nome, descricao: current.descricao, peso: current.peso, arquivado: current.arquivado }
    if (JSON.stringify(before) === JSON.stringify(next)) return afterChange(ctx)
    await GarimpeiroSettings.updateOne(
        { companyId: new Types.ObjectId(ctx.companyId), "criterios._id": current._id },
        {
            $set: { "criterios.$.nome": next.nome, "criterios.$.descricao": next.descricao, "criterios.$.peso": next.peso, "criterios.$.arquivado": next.arquivado, updatedBy: ctx.auth.userId, updatedAt: new Date() },
            $inc: { versao: 1 },
        },
    )
    const evento = input.arquivado === true && !current.arquivado ? "arquivar critério" : input.arquivado === false && current.arquivado ? "reativar critério" : "editar critério"
    await audit(ctx, { criterio: { id: criterionId, ...before } }, { criterio: { id: criterionId, ...next } }, evento)
    // Arquivar pode deixar o total possível abaixo da mínima: a tela avisa e o interruptor não liga até ajustar.
    return afterChange(ctx)
}

/** Excluir só critério que nunca pontuou uma empresa; os usados são arquivados (preserva o histórico). */
export async function deleteCriterion(ctx: CompanyContext, criterionId: string): Promise<GarimpeiroSettingsDto> {
    await assertCanConfigure(ctx)
    const settings = await loadGarimpeiroSettings(ctx.companyId)
    const current = findCriterion(settings, criterionId)
    if (current.usadoEm) throw new DomainError(409, "Este critério já pontuou empresas: arquive-o para preservar o histórico", "CRITERION_IN_USE")
    await GarimpeiroSettings.updateOne(
        { companyId: new Types.ObjectId(ctx.companyId), criterios: { $elemMatch: { _id: current._id, usadoEm: null } } },
        { $pull: { criterios: { _id: current._id } }, $set: { updatedBy: ctx.auth.userId, updatedAt: new Date() }, $inc: { versao: 1 } },
    )
    await audit(ctx, { criterio: { id: criterionId, nome: current.nome, peso: current.peso } }, {}, "excluir critério")
    return afterChange(ctx)
}

export async function reorderCriteria(ctx: CompanyContext, ids: string[]): Promise<GarimpeiroSettingsDto> {
    await assertCanConfigure(ctx)
    const settings = await loadGarimpeiroSettings(ctx.companyId)
    const current = settings.criterios.map((item) => String(item._id))
    if (ids.length !== current.length || new Set(ids).size !== ids.length || ids.some((id) => !current.includes(id))) {
        throw new DomainError(409, "A lista de critérios mudou. Atualize e tente novamente.", "STALE_CRITERIA")
    }
    const byId = new Map(settings.criterios.map((item) => [String(item._id), item]))
    await persist(ctx, { criterios: ids.map((id) => byId.get(id)!) })
    await audit(ctx, { ordem: current }, { ordem: ids }, "reordenar critérios")
    return afterChange(ctx)
}
