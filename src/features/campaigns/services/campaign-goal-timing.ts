import { Campaign, type ICampaign, type ICampaignSendPlan } from "@/lib/db/models/Campaign"
import type { CompanyContext } from "@/lib/auth/context"
import { loggerFor } from "@/lib/logger"
import { brasiliaDay } from "@/features/offers/constants"
import { brasiliaClock, campaignPhase, goalTiming, type GoalTiming } from "../utils/goal-status"
import type { SchedulePlan } from "../utils/schedule-plan"
import { plan } from "./campaign-dto"
import { getChannelLimit } from "./channel-limit-service"

/** Status em que o público já está congelado (a partir da aprovação): as metas calculadas têm realizado. */
export const FROZEN_STATUSES: readonly ICampaign["status"][] = ["agendada", "em_disparo", "pausada", "ativa", "concluida", "abortada"]

/** Cópia do plano de envio guardada na campanha (só o que o ritmo da meta de acionamento usa). */
export function toStoredPlan(schedule: SchedulePlan | null): ICampaignSendPlan | null {
    if (!schedule || !schedule.dias.length) return null
    return { total: schedule.dias.reduce((sum, day) => sum + day.envios, 0), dias: schedule.dias.map(({ data, envios, inicio, fim }) => ({ data, envios, inicio, fim })) }
}

type TimingCampaign = Pick<ICampaign, "status" | "periodo" | "metas" | "agenda" | "publicoEstimado" | "whatsappNumberId"> & { disparo?: Pick<ICampaign["disparo"], "planoEnvio"> | null }

/** Número de envio da campanha (o limite de 24 h é o dele, ZC-37). */
const numberOf = (campaign: Pick<ICampaign, "whatsappNumberId">) => (campaign.whatsappNumberId ? String(campaign.whatsappNumberId) : null)

/**
 * Fase e ritmo das metas de uma campanha. O plano de envio vem da cópia gravada na publicação;
 * campanha antiga sem cópia recalcula com o limite ATUAL da Meta (só quando há meta de acionamento
 * em andamento). Meta indisponível → sem ritmo de acionamento.
 */
export async function campaignGoalTiming(ctx: CompanyContext, campaign: TimingCampaign, now = new Date()): Promise<GoalTiming> {
    let plano = campaign.disparo?.planoEnvio ?? null
    const needsPlan = !plano && (campaign.metas ?? []).some((meta) => meta.metrica === "acionamento") && campaignPhase(campaign.status, campaign.periodo, brasiliaClock(now).day) === "em_andamento"
    if (needsPlan && campaign.agenda?.inicio) {
        try {
            plano = toStoredPlan(plan(campaign, (await getChannelLimit(ctx, numberOf(campaign))).limite))
        } catch (error) {
            loggerFor({ companyId: ctx.companyId, service: "campaigns.goals" }).warn({ err: error }, "[campaigns] Plano de envio indisponível: meta de acionamento sem ritmo")
        }
    }
    return goalTiming({ status: campaign.status, periodo: campaign.periodo, plano }, now)
}

/** "Iniciar agora": o plano gravado passa a começar agora (falha da Meta mantém o plano anterior). */
export async function replanFromNow(ctx: CompanyContext, campaign: Pick<ICampaign, "_id" | "agenda" | "publicoEstimado" | "whatsappNumberId">, now = new Date()): Promise<void> {
    try {
        const limite = (await getChannelLimit(ctx, numberOf(campaign))).limite
        const plano = toStoredPlan(plan({ ...campaign, agenda: { ...campaign.agenda, inicio: now } }, limite))
        if (plano) await Campaign.updateOne({ _id: campaign._id, companyId: ctx.companyId }, { $set: { "disparo.planoEnvio": plano } })
    } catch (error) {
        loggerFor({ companyId: ctx.companyId, service: "campaigns.goals" }).warn({ err: error }, "[campaigns] Não foi possível regravar o plano de envio ao iniciar agora")
    }
}

/**
 * Alteração aprovada de janela ou velocidade (#293): os dias já passados do plano gravado ficam; o restante
 * é replanejado a partir de agora com a agenda nova (falha da Meta mantém o plano anterior).
 */
export async function replanRemaining(ctx: CompanyContext, campaign: Pick<ICampaign, "_id" | "disparo" | "whatsappNumberId">, agenda: ICampaign["agenda"], now = new Date()): Promise<void> {
    const stored = campaign.disparo?.planoEnvio
    if (!stored?.dias?.length) return
    try {
        const today = brasiliaDay(now)
        const past = stored.dias.filter((dia) => dia.data < today)
        // ponytail: o que já saiu hoje volta a contar no restante (a fração da meta fica um pouco abaixo hoje).
        const remaining = Math.max(0, stored.total - past.reduce((sum, dia) => sum + dia.envios, 0))
        const limite = (await getChannelLimit(ctx, numberOf(campaign))).limite
        const next = toStoredPlan(plan({ agenda: { ...agenda, inicio: now }, publicoEstimado: { contatos: remaining, clientes: 0, exclusoes: { foraFiliais: 0, foraFiltros: 0, semWhatsapp: 0, optOut: 0 } } }, limite))
        await Campaign.updateOne({ _id: campaign._id, companyId: ctx.companyId }, { $set: { "disparo.planoEnvio": { total: stored.total, dias: [...past, ...(next?.dias ?? [])] } } })
    } catch (error) {
        loggerFor({ companyId: ctx.companyId, service: "campaigns.goals" }).warn({ err: error }, "[campaigns] Não foi possível regravar o plano de envio da alteração aprovada")
    }
}
