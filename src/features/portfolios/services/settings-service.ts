import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { PortfolioSettings } from "@/lib/db/models/PortfolioSettings"
import { recordAudit } from "@/lib/audit/record"
import type { CompanyContext } from "@/lib/auth/context"
import { loggerFor } from "@/lib/logger"
import { RETURN_DEFAULTS, SALE_TRIAL_DEFAULTS } from "../constants"
import type { ReturnSettingsInput, SaleTrialSettingsInput } from "../schemas"
import type { ReturnSettings } from "../utils/return-rule"
import type { SaleTrialSettings } from "../utils/sale-trial"
import { publishPortfoliosChanged } from "./events"

/** Devolução ao Bolsão da empresa (Configurações › Carteira, issue #88). Sem documento, vale o padrão. */
export async function getReturnSettings(companyId: string): Promise<ReturnSettings> {
    await dbConnect()
    const stored = await PortfolioSettings.findOne({ companyId }).select("devolucao").lean()
    const devolucao = stored?.devolucao
    if (!devolucao) return { ...RETURN_DEFAULTS }
    return { ativa: devolucao.ativa ?? RETURN_DEFAULTS.ativa, diasSemContato: devolucao.diasSemContato ?? RETURN_DEFAULTS.diasSemContato, diasAviso: devolucao.diasAviso ?? RETURN_DEFAULTS.diasAviso }
}

export async function saveReturnSettings(ctx: CompanyContext, input: ReturnSettingsInput): Promise<ReturnSettings> {
    const before = await getReturnSettings(ctx.companyId)
    const next: ReturnSettings = { ativa: input.ativa, diasSemContato: input.diasSemContato, diasAviso: input.diasAviso }
    await PortfolioSettings.updateOne({ companyId: new Types.ObjectId(ctx.companyId) }, { $set: { devolucao: next, updatedAt: new Date() } }, { upsert: true })
    await recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade: "ConfiguracaoCarteira", entidadeId: ctx.companyId, acao: "ATUALIZAR", antes: { devolucao: before }, depois: { devolucao: next } })
    loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId }).info({ devolucao: next }, "[carteira] Devolução ao Bolsão alterada")
    await publishPortfoliosChanged(ctx.companyId, null, "configuracao")
    return next
}

/** Prazo para vender cliente do Bolsão (Configurações › Carteira, issue #245). Sem documento, vale o padrão. */
export async function getSaleTrialSettings(companyId: string): Promise<SaleTrialSettings> {
    await dbConnect()
    const stored = await PortfolioSettings.findOne({ companyId }).select("testeBolsao").lean()
    const teste = stored?.testeBolsao
    if (!teste) return { ...SALE_TRIAL_DEFAULTS }
    return { ativo: teste.ativo ?? SALE_TRIAL_DEFAULTS.ativo, dias: teste.dias ?? SALE_TRIAL_DEFAULTS.dias, diasAviso: teste.diasAviso ?? SALE_TRIAL_DEFAULTS.diasAviso }
}

/** Mudar o prazo vale para quem entrar em teste depois: quem já está mantém a data gravada. */
export async function saveSaleTrialSettings(ctx: CompanyContext, input: SaleTrialSettingsInput): Promise<SaleTrialSettings> {
    const before = await getSaleTrialSettings(ctx.companyId)
    const next: SaleTrialSettings = { ativo: input.ativo, dias: input.dias, diasAviso: input.diasAviso }
    await PortfolioSettings.updateOne({ companyId: new Types.ObjectId(ctx.companyId) }, { $set: { testeBolsao: next, updatedAt: new Date() } }, { upsert: true })
    await recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade: "ConfiguracaoCarteira", entidadeId: ctx.companyId, acao: "ATUALIZAR", antes: { testeBolsao: before }, depois: { testeBolsao: next } })
    loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId }).info({ testeBolsao: next }, "[carteira] Prazo para vender cliente do Bolsão alterado")
    await publishPortfoliosChanged(ctx.companyId, null, "configuracao")
    return next
}
