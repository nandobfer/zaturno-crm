/**
 * Chaves de API nomeadas dos provedores de IA (chaveiro) — módulo PURO. Desde a ZC-75 o chaveiro (várias chaves, várias
 * em uso em rodízio e uma principal), as rotas e a tela são do módulo `/ia` da biblioteca; o CRM só reaproveita os ids e
 * o evento nos painéis de custo.
 */
export {
    AI_API_KEY_PROVIDER_IDS,
    AI_BILLING_PROVIDER_IDS,
    AI_PROVIDER_KEYS_UPDATED_EVENT,
    hasKeyBilling,
    isAiApiKeyProviderId,
    type AiApiKeyDto,
    type AiApiKeyProviderId,
} from "@nandobfer/integracoes/ia"
export { API_KEY_ID_PATTERN } from "@nandobfer/integracoes/modules/integrations/ia/features/ai/usage-key-filter"
