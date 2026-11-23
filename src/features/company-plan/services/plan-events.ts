import { Branch } from "@/lib/db/models/Branch"
import { companyBranchChannel } from "@/lib/pusher/channel-names"
import { publishCompanyEvent } from "@/lib/pusher/channels"
import { loggerFor } from "@/lib/logger"
import { COMPANY_PLAN_CHANGED_EVENT, PLAN_USAGE_UPDATED_EVENT } from "../constants"
import { COMPANY_BILLING_CHANGED_EVENT } from "@/features/billing/constants"

/**
 * Tempo real do plano da empresa (ZC-12): no canal da empresa e no de cada filial (quem tem escopo de filial só assina
 * os das suas filiais). Payload mínimo. Nunca lança: roda depois da mutação persistida.
 */
async function publish(companyId: string, event: string, payload: Record<string, unknown>): Promise<void> {
    try {
        const branches = await Branch.find({ companyId }).select("_id").lean()
        await publishCompanyEvent({
            companyId,
            filialId: null,
            event,
            payload,
            extraChannels: branches.map((branch) => companyBranchChannel(companyId, String(branch._id))),
        })
    } catch (error) {
        loggerFor({ companyId }).warn({ err: error, event }, "[plano] Falha ao avisar em tempo real")
    }
}

export function publishPlanUsageUpdated(companyId: string, feature: string): Promise<void> {
    return publish(companyId, PLAN_USAGE_UPDATED_EVENT, { companyId, feature })
}

export function publishCompanyPlanChanged(companyId: string): Promise<void> {
    return publish(companyId, COMPANY_PLAN_CHANGED_EVENT, { companyId })
}

/** Assinatura, bloco de vagas, intenção de checkout ou dados de cobrança mudaram (ZC-23). */
export function publishCompanyBillingChanged(companyId: string): Promise<void> {
    return publish(companyId, COMPANY_BILLING_CHANGED_EVENT, { companyId })
}
