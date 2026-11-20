import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { DashboardSettings, type IDashboardSettings } from "@/lib/db/models/DashboardSettings"
import { Product } from "@/lib/db/models/Product"
import { recordAudit } from "@/lib/audit/record"
import type { CompanyContext } from "@/lib/auth/context"
import { loggerFor } from "@/lib/logger"
import { Branch } from "@/lib/db/models/Branch"
import { companyBranchChannel, publishCompanyEvent } from "@/lib/pusher/channels"
import { isSalesAgentInUse } from "@/features/sales-agent/services/agent-usage"
import { DEFAULT_SALES_AGENT_DASHBOARD, DEFAULT_UNDELIVERED_HOURS, type DashboardSettingsInput, type SalesAgentDashboardInput } from "../schemas"
import type { DashboardSettingsDto, VolumeIndicatorDto } from "../types"

/**
 * Configurações dos dashboards da empresa (aba "Dashboards" em Configurações). Sem documento, valem
 * os padrões: nenhum indicador de volume e prazo de 24 h para "não entregue".
 */

export interface ResolvedDashboardSettings {
    prazoNaoEntregueHoras: number
    indicadoresVolume: VolumeIndicatorDto[]
    agenteVendedor: SalesAgentDashboardInput
}

const toAgent = (settings: Pick<IDashboardSettings, "agenteVendedor"> | null): SalesAgentDashboardInput => ({
    carteira: settings?.agenteVendedor?.carteira ?? DEFAULT_SALES_AGENT_DASHBOARD.carteira,
})

const toIndicators = (settings: Pick<IDashboardSettings, "indicadoresVolume"> | null): VolumeIndicatorDto[] =>
    (settings?.indicadoresVolume ?? []).map((item) => ({
        id: String(item._id),
        nome: item.nome,
        unidade: item.unidade,
        categorias: [...(item.categorias ?? [])],
        ativo: item.ativo !== false,
    }))

/** Configuração usada pelos relatórios (sem as opções de categoria). */
export async function loadDashboardSettings(companyId: string): Promise<ResolvedDashboardSettings> {
    await dbConnect()
    const settings = (await DashboardSettings.findOne({ companyId }).lean()) as IDashboardSettings | null
    return {
        prazoNaoEntregueHoras: settings?.prazoNaoEntregueHoras ?? DEFAULT_UNDELIVERED_HOURS,
        indicadoresVolume: toIndicators(settings),
        agenteVendedor: toAgent(settings),
    }
}

async function availableCategories(companyId: string, configured: VolumeIndicatorDto[]): Promise<string[]> {
    const used = (await Product.distinct("categoria", { companyId })) as string[]
    // Categoria já configurada continua visível mesmo sem produto (para poder ser removida).
    const all = new Set([...used, ...configured.flatMap((item) => item.categorias)].map((value) => value.trim()).filter(Boolean))
    return [...all].sort((a, b) => a.localeCompare(b, "pt-BR"))
}

export async function getDashboardSettings(ctx: CompanyContext): Promise<DashboardSettingsDto> {
    await dbConnect()
    const settings = (await DashboardSettings.findOne({ companyId: ctx.companyId }).lean()) as IDashboardSettings | null
    const indicadoresVolume = toIndicators(settings)
    return {
        prazoNaoEntregueHoras: settings?.prazoNaoEntregueHoras ?? DEFAULT_UNDELIVERED_HOURS,
        agenteVendedor: toAgent(settings),
        agenteEmUso: await isSalesAgentInUse(ctx.companyId),
        indicadoresVolume,
        categoriasDisponiveis: await availableCategories(ctx.companyId, indicadoresVolume),
        atualizadoEm: settings?.updatedAt ? settings.updatedAt.toISOString() : null,
    }
}

const snapshot = (settings: ResolvedDashboardSettings) => ({
    prazoNaoEntregueHoras: settings.prazoNaoEntregueHoras,
    agenteVendedor: settings.agenteVendedor,
    indicadoresVolume: settings.indicadoresVolume.map(({ nome, unidade, categorias, ativo }) => ({ nome, unidade, categorias, ativo })),
})

/** Grava a configuração inteira (indicador sem `id` é novo; o que sumiu da lista é removido). */
export async function updateDashboardSettings(ctx: CompanyContext, input: DashboardSettingsInput): Promise<DashboardSettingsDto> {
    const before = await loadDashboardSettings(ctx.companyId)
    const known = new Set(before.indicadoresVolume.map((item) => item.id))
    const indicadoresVolume = input.indicadoresVolume.map((item) => ({
        // Mantém o id de quem já existia (o filtro e a ordenação do ranking usam o id).
        _id: item.id && known.has(item.id) ? new Types.ObjectId(item.id) : new Types.ObjectId(),
        nome: item.nome,
        unidade: item.unidade,
        categorias: [...new Set(item.categorias.map((value) => value.trim()))],
        ativo: item.ativo,
    }))
    const agenteVendedor = input.agenteVendedor ?? before.agenteVendedor
    const saved = (await DashboardSettings.findOneAndUpdate(
        { companyId: ctx.companyId },
        { $set: { prazoNaoEntregueHoras: input.prazoNaoEntregueHoras, indicadoresVolume, agenteVendedor, updatedAt: new Date() }, $setOnInsert: { companyId: new Types.ObjectId(ctx.companyId) } },
        { upsert: true, returnDocument: "after" },
    ).lean()) as IDashboardSettings
    const after: ResolvedDashboardSettings = { prazoNaoEntregueHoras: saved.prazoNaoEntregueHoras, indicadoresVolume: toIndicators(saved), agenteVendedor: toAgent(saved) }

    await recordAudit({
        companyId: ctx.companyId,
        userId: ctx.auth.userId,
        authId: ctx.auth.authId,
        entidade: "ConfiguracaoDashboards",
        entidadeId: String(saved._id),
        acao: "ATUALIZAR",
        antes: snapshot(before),
        depois: snapshot(after),
    })
    loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId }).info({ indicadores: after.indicadoresVolume.length, prazo: after.prazoNaoEntregueHoras }, "[dashboard-settings] Configuração dos dashboards atualizada")
    // Vale para todos: publica também nos canais de filial (quem tem filial restrita só assina esses).
    const branches = await Branch.find({ companyId: ctx.companyId }).select("_id").lean()
    await publishCompanyEvent({
        companyId: ctx.companyId,
        filialId: null,
        event: "dashboard-settings-updated",
        payload: {},
        extraChannels: branches.map((branch) => companyBranchChannel(ctx.companyId, String(branch._id))),
    })
    return getDashboardSettings(ctx)
}
