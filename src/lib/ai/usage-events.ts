/**
 * Evento de tempo real "novo uso de IA registrado" (módulo PURO, usado no servidor e na tela).
 * Publicado no canal privado da integração do provedor (`private-integration-ai_jev`…); o payload
 * só carrega o provedor e a aba Consumo recarrega o resumo pela API autenticada.
 */

export const AI_USAGE_RECORDED_EVENT = "ai-usage-recorded"

export interface AiUsageRecordedPayload {
    provider: string
}

/** Tarifa oficial TypeSafe (JEV): entrada US$ 0,042 por milhão de tokens; saída gratuita. */
export const JEV_INPUT_PRICE_PER_MILLION_USD = 0.042

/** Dias de retenção de `ai_usage_logs` (TTL do modelo). */
export const AI_USAGE_RETENTION_DAYS = 180
