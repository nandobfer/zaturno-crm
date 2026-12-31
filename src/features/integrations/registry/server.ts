import { defineIntegrationServer, type IntegrationServerAdapter, type InternalJobRunner } from "@nandobfer/integracoes/server"
import { cronsServer } from "@nandobfer/integracoes/crons/server"
import { pusherServer } from "@nandobfer/integracoes/pusher/server"
import { smtpServer } from "@nandobfer/integracoes/smtp/server"
import { storageS3Server } from "@nandobfer/integracoes/storage-s3/server"
import { authServer } from "@nandobfer/integracoes/auth/server"
import { engramindServer } from "@nandobfer/integracoes/engramind/server"
import { exaServer } from "@nandobfer/integracoes/exa/server"
import { fxPtaxServer } from "@nandobfer/integracoes/fx-ptax/server"
import { modelsDevServer } from "@nandobfer/integracoes/models-dev/server"
import { pagamentosServer } from "@nandobfer/integracoes/pagamentos/server"
import { perfixServer } from "@nandobfer/integracoes/perfix/server"
import { temaServer } from "@nandobfer/integracoes/tema/server"
import { termosServer } from "@nandobfer/integracoes/termos/server"
import { planosServer } from "@nandobfer/integracoes/planos/server"
import { landingServer } from "@nandobfer/integracoes/landing/server"
import { guiasServer } from "@nandobfer/integracoes/guias/server"
import { aiServerAdapters } from "@nandobfer/integracoes/ia/server"
import { MODELS_DEV_MODULE_OPTIONS } from "@/lib/ai/pricing/server"
import { FX_PTAX_MODULE_OPTIONS } from "@/features/ai-billing/server/fx"
import { PAGAMENTOS_MODULE_OPTIONS } from "@/features/billing/services/payments-module"
import { ENGRAMIND_MODULE_OPTIONS } from "@/features/engramind/server/module"
import { TERMOS_MODULE_OPTIONS } from "@/features/legal/services/module"
import { PERFIX_MODULE_OPTIONS } from "@/features/perfix/server/module"
import { TEMA_MODULE_OPTIONS } from "@/features/platform-theme/services/module"
import { passwordResetModuleOptions } from "@/features/auth/services/password-reset-module"
import { authEmailsOptions, inviteModuleOptions, signupEmailModuleOptions } from "@/features/auth/services/account-emails-module"
import { PLANOS_MODULE_OPTIONS } from "@/features/plans/services/module"
import { LANDING_MODULE_OPTIONS } from "@/features/landing/services/module"
import { GUIAS_MODULE_OPTIONS } from "@/features/guides/services/module"
import {
    ALERTS_JOB_ID,
    CLASSIFICADOR_JOB_ID,
    CONVERSATION_RESERVATION_JOB_ID,
    ENGRAMIND_PENDING_WRITES_JOB_ID,
    GARIMPEIRO_JOB_ID,
    INBOUND_ROUTING_JOB_ID,
    MARKETING_CONVERSIONS_JOB_ID,
    MARKETING_GOOGLE_ADS_JOB_ID,
    RECONCILIATION_JOB_ID,
    MARKETING_JOB_ID,
    INTEGRATION_IDS,
    MARKETING_LEAD_ADS_JOB_ID,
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
    isAiIntegrationId,
    isModuleIntegrationId,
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
    [RECONCILIATION_JOB_ID]:async()=>(await import("@/features/marketing/reconciliation/job")).reconcileWeekly(),
    [MARKETING_JOB_ID]: async () => (await import("@/features/marketing/services/retention-service")).runMarketingRoutine(),
    [MARKETING_CONVERSIONS_JOB_ID]: async () => {
 const result=await (await import("@/features/marketing/conversions/services/conversion-processor")).runConversionsRoutine()
 const resume=await (await import("@/features/marketing/reconciliation/job")).reconcileWeekly(true)
 return `${result} · ${resume}`
 },
    [MARKETING_GOOGLE_ADS_JOB_ID]: async () => (await import("@/features/marketing/google-ads/services/processor")).runGoogleAdsRoutine(),
    [MARKETING_LEAD_ADS_JOB_ID]: async () => `Recebimentos processados: ${await (await import("@/features/marketing/meta-lead-ads/services/processing")).runLeadAdsQueue()}`,
    [INBOUND_ROUTING_JOB_ID]: async () => (await import("@/features/whatsapp/inbound/inbound-routing")).runPendingInboundRouting(),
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

/** Identidade do CRM nas chamadas dos módulos a serviços externos. */
const CRM_USER_AGENT = "zaturno-crm"

/**
 * IA (ZC-75): "Provedores de IA" (testes dos provedores, rotas `/api/ai/...`, rotinas do custo e das assinaturas e os
 * provedores customizados), "Agentes" (o teste vem dos agentes do Zaturno) e cada provedor fixo.
 */
const AI_ADAPTERS: ReadonlyMap<string, IntegrationServerAdapter> = new Map(
    aiServerAdapters({ agentsTester: async (context) => (await import("@/features/ai/server/agents-hub")).testAgentsHub(context) }).flatMap((adapter) => (adapter.id ? [[adapter.id, adapter] as const] : [])),
)

/** Provedores customizados (`ai_custom_<slug>`): adaptador por tipo, sem id fixo. */
export const CRM_KIND_ADAPTERS: readonly IntegrationServerAdapter[] = aiServerAdapters().filter((adapter) => !adapter.id)

function adapterFor(id: IntegrationId): IntegrationServerAdapter {
    if (isAiIntegrationId(id)) return AI_ADAPTERS.get(id)!
    if (isModuleIntegrationId(id)) {
        switch (id) {
            case "auth":
                // "Esqueci minha senha" (ZC-78): a conta é o perfil do CRM; a configuração inteira fica na integração. Sem a
                // URL pública (produção sem NEXT_PUBLIC_APP_URL), a recuperação fica indisponível. ZC-82: o convite por e-mail e a
                // confirmação de cadastro, com a mesma regra da URL e a marca do Tema.
                return authServer({
                    passwordReset: passwordResetModuleOptions() ?? undefined,
                    invite: inviteModuleOptions() ?? undefined,
                    signupEmail: signupEmailModuleOptions() ?? undefined,
                    emails: authEmailsOptions(),
                })
            case "exa":
                return exaServer({ userAgent: CRM_USER_AGENT })
            case "fx_ptax":
                return fxPtaxServer(FX_PTAX_MODULE_OPTIONS)
            case "models_dev":
                return modelsDevServer(MODELS_DEV_MODULE_OPTIONS)
            case "perfix":
                return perfixServer(PERFIX_MODULE_OPTIONS)
            case "termos":
                return termosServer(TERMOS_MODULE_OPTIONS)
            case "tema":
                return temaServer(TEMA_MODULE_OPTIONS)
            case "pagamentos":
                return pagamentosServer(PAGAMENTOS_MODULE_OPTIONS)
            case "engramind":
                return engramindServer(ENGRAMIND_MODULE_OPTIONS)
            // ZC-76: as rotas da cobrança (`planos/products*`) e das empresas do editor (`guides/empresas`) são do CRM.
            case "planos":
                return planosServer({ ...PLANOS_MODULE_OPTIONS, routes: INTEGRATION_ROUTES.planos ?? [] })
            case "landing":
                return landingServer(LANDING_MODULE_OPTIONS)
            case "guides":
                return guiasServer({ ...GUIAS_MODULE_OPTIONS, routes: INTEGRATION_ROUTES.guides ?? [] })
        }
    }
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

export const CRM_SERVER_ADAPTERS: readonly IntegrationServerAdapter[] = [...INTEGRATION_IDS.map(adapterFor), ...CRM_KIND_ADAPTERS]
