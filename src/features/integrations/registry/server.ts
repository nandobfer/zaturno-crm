import { defineIntegrationServer, type IntegrationServerAdapter, type InternalJobRunner } from "@nandobfer/integracoes/server"
import { cronsServer } from "@nandobfer/integracoes/crons/server"
import { pusherServer } from "@nandobfer/integracoes/pusher/server"
import { smtpServer } from "@nandobfer/integracoes/smtp/server"
import { storageS3Server } from "@nandobfer/integracoes/storage-s3/server"
import {
    AI_SUBSCRIPTION_DAYS_JOB_ID,
    ALERTS_JOB_ID,
    CLASSIFICADOR_JOB_ID,
    CONVERSATION_RESERVATION_JOB_ID,
    ENGRAMIND_PENDING_WRITES_JOB_ID,
    FX_PTAX_JOB_ID,
    GARIMPEIRO_JOB_ID,
    INTEGRATION_IDS,
    MORNING_SUMMARY_JOB_ID,
    PAYMENTS_JOB_ID,
    PORTFOLIO_COVERAGE_JOB_ID,
    PORTFOLIO_IMPORTANCE_JOB_ID,
    PORTFOLIO_RETURN_JOB_ID,
    PRICE_VIGENCIA_JOB_ID,
    SALES_AGENT_KNOWLEDGE_CLEANUP_JOB_ID,
    SALES_AGENT_KNOWLEDGE_JOB_ID,
    VISITS_JOB_ID,
    WHATSAPP_WEB_HISTORY_JOB_ID,
    type IntegrationId,
} from "@/lib/integrations/catalog"
import { INTEGRATION_TESTERS } from "../testers/testers"
import { INTEGRATION_ROUTES } from "./routes"

/**
 * Partes de servidor das integrações do CRM: o teste de conexão de cada uma, as rotas próprias (nos caminhos de
 * sempre) e os executores das rotinas internas, declaradas na integração Crons.
 */

/** Rotinas internas do CRM (a verificação de status das integrações vem da biblioteca). */
const CRM_JOBS: Readonly<Record<string, InternalJobRunner>> = {
    [PRICE_VIGENCIA_JOB_ID]: async () => (await import("@/features/products/services/price-vigencia-job")).notifyPriceVigencia(),
    [CLASSIFICADOR_JOB_ID]: async () => (await import("@/features/classificador/services/classification-service")).classifyAllCompanies(),
    [PORTFOLIO_COVERAGE_JOB_ID]: async () => (await import("@/features/portfolios/services/coverage-service")).runCoverageTransitions(),
    [PORTFOLIO_RETURN_JOB_ID]: async () => (await import("@/features/portfolios/services/return-job")).runReturnToBolsao(),
    [CONVERSATION_RESERVATION_JOB_ID]: async () => (await import("@/features/conversations/services/campaign-reservation")).runCampaignReservations(),
    [PORTFOLIO_IMPORTANCE_JOB_ID]: async () => (await import("@/features/client-importance/services/importance-service")).recalculateAllCompanies(),
    [MORNING_SUMMARY_JOB_ID]: async () => (await import("@/features/my-day/services/morning-summary-job")).runMorningSummaries(),
    [VISITS_JOB_ID]: async () => (await import("@/features/visits/services/visit-job")).runVisitRoutine(),
    [ALERTS_JOB_ID]: async () => (await import("@/features/alerts/services/alert-job")).runAlertRoutine(),
    [SALES_AGENT_KNOWLEDGE_JOB_ID]: async () => (await import("@/features/sales-agent/knowledge/reading-service")).runKnowledgeReading(),
    [SALES_AGENT_KNOWLEDGE_CLEANUP_JOB_ID]: async () => (await import("@/features/sales-agent/knowledge/cleanup-service")).runKnowledgeCleanup(),
    [WHATSAPP_WEB_HISTORY_JOB_ID]: async () => (await import("@/features/whatsapp/evolution/server/history-sync")).resumeHistorySyncs(),
    [ENGRAMIND_PENDING_WRITES_JOB_ID]: async () => {
        const { flushPendingWrites } = await import("@/features/engramind/server/pending-writes")
        const result = await flushPendingWrites()
        return `${result.delivered} entregue(s), ${result.failed} recusada(s), ${result.remaining} na fila`
    },
    [GARIMPEIRO_JOB_ID]: async () => (await import("@/features/garimpeiro/services/queue")).enqueueGarimpeiroCycle(),
    [PAYMENTS_JOB_ID]: async () => {
        const { describeRoutineSummary, runBillingRoutine } = await import("@/features/billing/services/billing-routine")
        return describeRoutineSummary(await runBillingRoutine())
    },
    [FX_PTAX_JOB_ID]: async () => (await import("@/features/ai-billing/server/fx")).runFxPtaxRoutine(),
    [AI_SUBSCRIPTION_DAYS_JOB_ID]: async () => (await import("@/features/ai-billing/server/subscription-days")).runSubscriptionDaysRoutine(),
}

/** Ganchos a cada tick de minuto do agendador (depois das rotinas). */
export const CRM_SCHEDULER_TICK_HOOKS = [
    {
        // Fila do Agente Garimpeiro (ZC-50): reconcilia turnos interrompidos e inicia os da fila (até o limite de
        // simultâneos no processo). Só reivindica e dispara: os turnos rodam em segundo plano no processo.
        failureMessage: "[scheduler] Falha ao andar a fila do Agente Garimpeiro",
        run: async (now: Date) => (await import("@/features/garimpeiro/services/queue")).pumpGarimpeiroQueue(now),
    },
] as const

function adapterFor(id: IntegrationId): IntegrationServerAdapter {
    const extension = { tester: INTEGRATION_TESTERS[id], routes: INTEGRATION_ROUTES[id] ?? [] }
    switch (id) {
        case "pusher":
            return pusherServer(extension)
        case "smtp":
            return smtpServer(extension)
        case "storage_s3":
            return storageS3Server(extension)
        case "crons":
            return cronsServer({ ...extension, routesLabel: "/api/routines/*", jobs: CRM_JOBS })
        default:
            return defineIntegrationServer({ id, ...extension })
    }
}

export const CRM_SERVER_ADAPTERS: readonly IntegrationServerAdapter[] = INTEGRATION_IDS.map(adapterFor)
