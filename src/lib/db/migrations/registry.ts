import { perfixPermissionsMigration } from "./perfix-permissions"
/**
 * Lista das migrações do CRM, na ordem de execução. Importado dinamicamente por
 * `runMigrations()` para evitar ciclos de import com os modelos.
 */
import { registerMigrations } from "./index"
import { bootstrapRolesMigration } from "./bootstrap-roles"
import { seedIntegrationsFromEnv } from "./seed-integrations-from-env"
import { repairIntegrationIndexes } from "./repair-integration-indexes"
import { funnelLeadEntriesMigration } from "./funnel-lead-entries"
import { funnelColumnsMigration } from "./funnel-columns"
import { roleScopeEmpresaMigration } from "./role-scope-empresa"
import { branchErpIndexMigration } from "./branch-erp-index"
import { clientOptionalDocumentMigration } from "./client-optional-document"
import { removeCampaignTemplatePermissionMigration } from "./remove-campaign-template-permission"
import { removeIntegrationExplorePermissionsMigration } from "./remove-integration-explore-permissions"
import { removeCompanyMessageCostMigration } from "./remove-company-message-cost"
import { removeCompanyEntryMigration } from "./remove-company-entry"
import { campaignRecipientSendStateMigration } from "./campaign-recipient-send-state"
import { productsAndOffersMigration } from "./products-and-offers"
import { customFieldsIndexMigration } from "./custom-fields-index"
import { campaignReportPermissionsMigration } from "./campaign-report-permissions"
import { funnelMoveJustificationMigration } from "./funnel-move-justification"
import { clientBranchPermissionMigration } from "./client-branch-permission"
import { bolsaoMigration } from "./bolsao"
import { conversationAssignPermissionsMigration } from "./conversation-assign-permissions"
import { proposalPermissionsMigration } from "./proposal-permissions"
import { salesAgentPermissionsMigration } from "./sales-agent-permissions"
import { salesAgentInstructionsV2Migration } from "./sales-agent-instructions-v2"
import { salesAgentInstructionsV3Migration } from "./sales-agent-instructions-v3"
import { agentRenameAtendenteMigration } from "./agent-rename-atendente"
import { quoteSendPermissionMigration } from "./quote-send-permission"
import { quoteCodesMigration } from "./quote-codes"
import { proposalCategoriesMigration } from "./proposal-categories"
import { productPricesByUfMigration } from "./product-prices-by-uf"
import { priceImportPermissionMigration, productSettingsPermissionsMigration } from "./product-settings-permissions"
import { goalTypesPermissionsMigration } from "./goal-types-permissions"
import { proposalClientIndexMigration } from "./proposal-client-index"
import { conversationReplyOthersPermissionMigration } from "./conversation-reply-others-permission"
import { funnelBulkPermissionsMigration } from "./funnel-bulk-permissions"
import { agentSessionCampaignMigration } from "./agent-session-campaign"
import { customFieldDecimalsMigration } from "./custom-field-decimals"
import { clientBolsaoMigration } from "./client-bolsao"
import { portfolioPermissionMigration } from "./portfolio-permission"
import { stockPermissionsMigration } from "./stock-permissions"
import { agendaPermissionMigration } from "./agenda-permission"
import { classificadorMigration } from "./classificador"
import { purchaseHistoryPermissionsMigration } from "./purchase-history-permissions"
import { portfolioMovementMigration } from "./portfolio-movement"
import { clientImportanceMigration } from "./client-importance"
import { clientHistoryIndexesMigration } from "./client-history-indexes"
import { salesPreferencesPermissionMigration } from "./sales-preferences-permission"
import { myDayPermissionMigration } from "./my-day-permission"
import { visitsPermissionMigration } from "./visits-permission"
import { clientExportPermissionMigration } from "./client-export-permission"
import { audiencePresetsPermissionMigration } from "./audience-presets-permission"
import { learningCategoriesSeedMigration } from "./learning-categories-seed"
import { unclosedQuotesIndexMigration } from "./unclosed-quotes-index"
import { aiProviderApiKeysMigration } from "./ai-provider-api-keys"
import { aiProviderSelectedApiKeysMigration } from "./ai-provider-selected-api-keys"
import { aiFallbackListMigration } from "./ai-fallback-list"
import { aiUsageKeyIndexMigration } from "./ai-usage-key-index"
import { aiKeyRingPrincipalMigration } from "./ai-key-ring-principal"
import { aiEnvKeysToKeyRingMigration } from "./ai-env-keys-to-key-ring"
import { aiLibIndexesMigration } from "./ai-lib-indexes"
import { aiConsumptionBackfillMigration } from "./ai-consumption-backfill"
import { alertsPermissionsMigration } from "./alerts-permissions"
import { alertsBulkIgnorePermissionMigration } from "./alerts-bulk-ignore-permission"
import { salesAgentKnowledgeIndexesMigration } from "./sales-agent-knowledge-indexes"
import { paymentsIntegrationMigration } from "./payments-integration"
import { plansFeaturesAndDefaultMigration } from "./plans-features-and-default"
import { companyPlanPermissionsMigration } from "./company-plan-permissions"
import { companyRolesIndexesMigration } from "./company-roles-indexes"
import { companyRolesPermissionsMigration } from "./company-roles-permissions"
import { whatsappMultiNumbersMigration } from "./whatsapp-multi-numbers"
import { whatsappSelectPermissionMigration } from "./whatsapp-select-permission"
import { whatsappCostsPermissionsMigration } from "./whatsapp-costs-permissions"
import { whatsappWebIndexesMigration } from "./whatsapp-web-indexes"
import { whatsappSentMessagesBackfillMigration } from "./whatsapp-sent-messages-backfill"
import { garimpeiroPermissionsMigration } from "./garimpeiro-permissions"
import { garimpeiroIndexesMigration } from "./garimpeiro-indexes"
import { salesAgentSimulationLogIndexesMigration } from "./sales-agent-simulation-log-indexes"
import { agentSessionOpeningIndexMigration } from "./agent-session-opening-index"
import {marketingDashboardMigration} from "./marketing-dashboard"
import { marketingOriginMigration } from "./marketing-origin"
import { marketingConversionsMigration } from "./marketing-conversions"
import { marketingGoogleAdsMigration } from "./marketing-google-ads"
import { marketingMetaConversionLeadsMigration } from "./marketing-meta-conversion-leads"
import { marketingMetaLeadAdsMigration } from "./marketing-meta-lead-ads"
import { marketingMetaWhatsAppMigration } from "./marketing-meta-whatsapp"
import { marketingMetaWebMigration } from "./marketing-meta-web"
import { marketingSitesMigration } from "./marketing-sites"
import { marketingWhatsAppReferencesMigration } from "./marketing-whatsapp-references"

registerMigrations(
    bootstrapRolesMigration,
    { name: "seed-integrations-from-env", run: () => seedIntegrationsFromEnv() },
    { name: "repair-integration-indexes", run: () => repairIntegrationIndexes() },
    // Antes de `funnel-lead-entries`: preenche `emAndamento` antes de qualquer `Lead.createIndexes()`.
    funnelColumnsMigration,
    funnelLeadEntriesMigration,
    roleScopeEmpresaMigration,
    // Antes de `branch-erp-index`: troca o índice do documento do cliente pelo parcial antes do `Client.createIndexes()`.
    clientOptionalDocumentMigration,
    branchErpIndexMigration,
    removeCampaignTemplatePermissionMigration,
    removeCompanyMessageCostMigration,
    removeCompanyEntryMigration,
    campaignRecipientSendStateMigration,
    productsAndOffersMigration,
    customFieldsIndexMigration,
    campaignReportPermissionsMigration,
    funnelMoveJustificationMigration,
    clientBranchPermissionMigration,
    bolsaoMigration,
    conversationAssignPermissionsMigration,
    proposalPermissionsMigration,
    quoteSendPermissionMigration,
    quoteCodesMigration,
    proposalCategoriesMigration,
    productPricesByUfMigration,
    productSettingsPermissionsMigration,
    priceImportPermissionMigration,
    goalTypesPermissionsMigration,
    proposalClientIndexMigration,
    salesAgentPermissionsMigration,
    salesAgentInstructionsV2Migration,
    salesAgentInstructionsV3Migration,
    agentRenameAtendenteMigration,
    conversationReplyOthersPermissionMigration,
    funnelBulkPermissionsMigration,
    agentSessionCampaignMigration,
    customFieldDecimalsMigration,
    clientBolsaoMigration,
    portfolioPermissionMigration,
    stockPermissionsMigration,
    agendaPermissionMigration,
    // ZC-48 (`agent-rename-classificador`) saiu do boot na ZC-50: produção e QA já migraram e o nome "garimpeiro" é do novo agente.
    classificadorMigration,
    purchaseHistoryPermissionsMigration,
    portfolioMovementMigration,
    clientImportanceMigration,
    clientHistoryIndexesMigration,
    salesPreferencesPermissionMigration,
    myDayPermissionMigration,
    visitsPermissionMigration,
    clientExportPermissionMigration,
    audiencePresetsPermissionMigration,
    learningCategoriesSeedMigration,
    unclosedQuotesIndexMigration,
    aiProviderApiKeysMigration,
    // Depois de `ai-provider-api-keys`: a chave copiada do legado já nasce em `selectedApiKeyIds`.
    aiProviderSelectedApiKeysMigration,
    // `ai-opencode-to-go` (ZC-53) saiu do boot na ZC-75: produção e QA já migraram, e o OpenCode de sessão voltou ao
    // catálogo com o módulo /ia — rodar de novo apagaria a configuração dele e tiraria dos agentes quem o escolhesse.
    aiUsageKeyIndexMigration,
    alertsPermissionsMigration,
    alertsBulkIgnorePermissionMigration,
    salesAgentKnowledgeIndexesMigration,
    plansFeaturesAndDefaultMigration,
    companyPlanPermissionsMigration,
    paymentsIntegrationMigration,
    companyRolesIndexesMigration,
    companyRolesPermissionsMigration,
    whatsappMultiNumbersMigration,
    whatsappSelectPermissionMigration,
    whatsappCostsPermissionsMigration,
    aiFallbackListMigration,
    whatsappWebIndexesMigration,
    garimpeiroPermissionsMigration,
    garimpeiroIndexesMigration,
    whatsappSentMessagesBackfillMigration,
    salesAgentSimulationLogIndexesMigration,
    perfixPermissionsMigration,
    // ZC-75 (IA do módulo `/ia`): a principal de cada chaveiro, as chaves que estavam só no `.env`, os índices das
    // coleções novas e o histórico da aba Consumo (depois dos índices: o `dedupKey` único já existe).
    aiKeyRingPrincipalMigration,
    aiEnvKeysToKeyRingMigration,
    aiLibIndexesMigration,
    aiConsumptionBackfillMigration,
    // ZC-82: chaves de explorar das integrações sem API (lib v0.21.0) saem dos perfis gravados.
    removeIntegrationExplorePermissionsMigration,
    // ZC-90: índice único da mensagem que abriu o atendimento, conferido no banco antes de qualquer encaminhamento.
    agentSessionOpeningIndexMigration,
    // ZC-93: unicidade da interação publicitária e da configuração de Marketing antes de receber mensagens.
    marketingOriginMigration,
    // ZC-95: unicidade das ocorrências, revisões e processamentos antes de a rotina de conversões rodar.
    marketingConversionsMigration,
    // ZC-96: unicidade da submissão, da página e do formulário antes de o webhook dos formulários receber eventos.
    marketingMetaLeadAdsMigration,
    // ZC-100: unicidade do envio lógico à Meta antes de qualquer transmissão.
    marketingMetaWhatsAppMigration,
    marketingMetaConversionLeadsMigration,
    // ZC-94: unicidade dos envios de formulário e do lead que cada um cria, antes de abrir o recebimento.
    marketingSitesMigration,
    // ZC-97: unicidade da referência do WhatsApp, da solicitação e da mensagem antes de emitir ou vincular.
    marketingWhatsAppReferencesMigration,
    // ZC-98: unicidade dos vínculos e das autorizações do Google Ads antes de a rotina de envios rodar.
    marketingGoogleAdsMigration,
    // ZC-99: vínculos, sinais do site e fila dos envios de formulário antes de a rotina de conversões rodar.
    marketingMetaWebMigration,
    marketingDashboardMigration,
)
