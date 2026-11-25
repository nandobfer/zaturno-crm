import type { CompanyContext } from "@/lib/auth/context"
import { loggerFor } from "@/lib/logger"
import { canSeeTeamAlerts } from "@/features/alerts/services/alert-service"
import { loadAlertSettings } from "@/features/alerts/services/alert-settings-service"
import { costReadings } from "@/features/alerts/rules/whatsapp-cost-rule"
import type { CostBannerDto } from "@/features/company-plan/utils/cost-banner"
import { parseCostAlertConfig } from "./alert-config"
import { loadSpendBasis } from "./spend-status"

/**
 * Faixa vermelha de custo no topo (ZC-45): com o alerta de custo ligado e "Mostrar a faixa vermelha no topo", para
 * quem vê o alerta (Equipe com a carteira sem restrição e a chave de custos, R6). Mesma leitura do alerta: o maior
 * percentual entre os escopos configurados. Falha de leitura = sem faixa (a tela não quebra; o detalhe vai ao log).
 */
export async function getCostBanner(ctx: CompanyContext, now = new Date()): Promise<CostBannerDto> {
    const none: CostBannerDto = { nivel: null, percent: null }
    if (!ctx.can("settings.whatsapp.costs.view") || !(await canSeeTeamAlerts(ctx))) return none
    try {
        const settings = await loadAlertSettings(ctx.companyId)
        const cost = settings.custo_whatsapp
        const config = parseCostAlertConfig(cost.config)
        if (!cost.ligado || !config.faixaTopo) return none
        const top = costReadings(await loadSpendBasis(ctx.companyId, now), config, ctx.companyId).sort((a, b) => b.percent - a.percent)[0]
        if (!top) return none
        return { nivel: top.percent >= 100 ? "atingido" : top.faixa, percent: top.percent }
    } catch (error) {
        loggerFor({ companyId: ctx.companyId }).warn({ err: error }, "[whatsapp] Faixa de custo indisponível")
        return none
    }
}
