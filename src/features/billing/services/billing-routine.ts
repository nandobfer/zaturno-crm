import { recordAudit } from "@/lib/audit/record"
import { dbConnect } from "@/lib/db"
import { BillingSubscription, type IBillingSubscription } from "@/lib/db/models/BillingSubscription"
import { integrationDebug } from "@/lib/integrations/debug"
import { loggerFor } from "@/lib/logger"
import { isGatewayError } from "@/lib/payments/errors"
import { isPaymentsReady, buildGateway, loadPaymentsSettings } from "@/lib/payments/resolve"
import { publishCompanyBillingChanged } from "@/features/company-plan/services/plan-events"
import { AUDIT_SUBSCRIPTION_ENTITY, CANCEL_LEAD_MS } from "../constants"
import { SYSTEM_ACTOR } from "./apply-plan"
import { endAccess } from "./event-processor"

/**
 * Rotina `pagamentos` (ZC-23), no agendador de rotinas (Docker: `instrumentation.ts`; Vercel: tick do Vercel Cron):
 *
 * 1. Cancela no gateway o que está agendado (plano, blocos de vagas e a assinatura antiga da troca de ciclo) quando
 *    falta 24 h ou menos para a próxima cobrança — o gateway cancela na hora, então a cobrança seguinte não acontece.
 *    Idempotente; com o gateway fora do ar, tenta de novo na próxima rodada. Depois do envio o desfazer some.
 * 2. Encerra o acesso no fim do período pago (o limite de usuários cai; o plano volta ao padrão ou à sobreposição).
 *
 * Cada item tem a própria captura: a falha de um não derruba os demais, e o resumo (com as falhas) vai para o log da
 * rotina, que o dono acompanha na integração Crons.
 */

export interface RoutineSummary {
    enviados: number
    encerrados: number
    falhas: number
}

function describe(error: unknown): string {
    return isGatewayError(error) ? error.describe() : error instanceof Error ? error.message : String(error)
}

/** Hora de enviar o cancelamento: 24 h antes da próxima cobrança (sem data de cobrança, o fim do período). */
export function cancelDueAt(sub: Pick<IBillingSubscription, "proximaCobranca" | "periodoFim">): Date {
    const charge = sub.proximaCobranca ?? sub.periodoFim
    return new Date(charge.getTime() - CANCEL_LEAD_MS)
}

export async function runBillingRoutine(now = new Date()): Promise<RoutineSummary> {
    const summary: RoutineSummary = { enviados: 0, encerrados: 0, falhas: 0 }
    const dbg = integrationDebug("pagamentos")
    await dbConnect()

    const scheduled = await BillingSubscription.find({ cancelamentoAgendadoPara: { $ne: null }, enviadoAoGatewayEm: null, estado: { $in: ["ativa", "em_retentativa"] } }).lean<IBillingSubscription[]>()
    const due = scheduled.filter((sub) => cancelDueAt(sub).getTime() <= now.getTime())
    if (due.length > 0) {
        const settings = await loadPaymentsSettings()
        if (!isPaymentsReady(settings, { requireWebhook: false })) {
            summary.falhas += due.length
            dbg.warn(`${due.length} cancelamento(s) agendado(s) aguardando: a integração Pagamentos não está configurada`)
        } else {
            const gateway = buildGateway(settings.gatewayId!, settings.apiKey!, settings.modo)
            for (const sub of due) {
                if (sub.gateway !== gateway.id || sub.modo !== settings.modo) continue
                try {
                    await gateway.cancelSubscription(sub.subscriptionId)
                    const acessoAte = sub.cancelamentoAgendadoPara && sub.cancelamentoAgendadoPara < sub.periodoFim ? sub.cancelamentoAgendadoPara : sub.periodoFim
                    await BillingSubscription.updateOne({ _id: sub._id, enviadoAoGatewayEm: null }, { $set: { enviadoAoGatewayEm: now, acessoAte } })
                    await recordAudit({
                        companyId: sub.companyId,
                        ...SYSTEM_ACTOR,
                        entidade: AUDIT_SUBSCRIPTION_ENTITY,
                        entidadeId: String(sub._id),
                        acao: "CANCELAR",
                        depois: { tipo: sub.tipo, planoId: sub.planoId, quantidade: sub.quantidade, enviadoAoGateway: true, acessoAte },
                    })
                    void publishCompanyBillingChanged(String(sub.companyId))
                    summary.enviados++
                } catch (error) {
                    summary.falhas++
                    loggerFor({ companyId: String(sub.companyId) }).warn({ err: describe(error), subscriptionId: sub.subscriptionId }, "[billing] Cancelamento agendado não enviado; nova tentativa na próxima rodada")
                    dbg.warn(`Cancelamento agendado não enviado (${describe(error)}); nova tentativa na próxima rodada`)
                }
            }
        }
    }

    const expired = await BillingSubscription.find({ estado: { $in: ["ativa", "em_retentativa", "cancelada"] }, acessoAte: { $ne: null, $lte: now } }).lean<IBillingSubscription[]>()
    for (const sub of expired) {
        try {
            await endAccess(sub, now, "Fim do período pago")
            void publishCompanyBillingChanged(String(sub.companyId))
            summary.encerrados++
        } catch (error) {
            summary.falhas++
            loggerFor({ companyId: String(sub.companyId) }).error({ err: describe(error) }, "[billing] Falha ao encerrar o acesso vencido")
        }
    }
    return summary
}

export function describeRoutineSummary(summary: RoutineSummary): string {
    return `${summary.enviados} cancelamento(s) enviado(s), ${summary.encerrados} acesso(s) encerrado(s), ${summary.falhas} falha(s)`
}
