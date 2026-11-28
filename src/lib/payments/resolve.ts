/**
 * Configuração e gateway em uso (integração "Pagamentos") pelo módulo `@nandobfer/integracoes/pagamentos` (ZC-71):
 * gateway e modo escolhidos, a chave do modo, o webhook registrado e o adapter do provedor. A central sobe no
 * primeiro uso (o módulo lê a integração por ela).
 */
import type * as pagamentos from "@nandobfer/integracoes/pagamentos/server"
import type { GatewayMode, PaymentGatewayId } from "@nandobfer/integracoes/pagamentos"

export { DEFAULT_PAYMENT_GATEWAY, buildGateway, isPaymentsReady, requiredKeyPermissions, webhookCodecOf, type PaymentsAvailability, type PaymentsSettings } from "@nandobfer/integracoes/pagamentos/server"
export { PAYMENTS_NOT_CONFIGURED, PAYMENTS_NOT_CONFIGURED_MESSAGE, gatewayLabel, secretKeysForMode } from "@nandobfer/integracoes/pagamentos"

const server = async () => {
    await import("@/lib/integrations/runtime")
    return import("@nandobfer/integracoes/pagamentos/server")
}

export async function loadPaymentsSettings(): ReturnType<typeof pagamentos.loadPaymentsSettings> {
    return (await server()).loadPaymentsSettings()
}

export async function requirePaymentGateway(options: { requireWebhook?: boolean } = {}): ReturnType<typeof pagamentos.requirePaymentGateway> {
    return (await server()).requirePaymentGateway(options)
}

export async function getPaymentsAvailability(): ReturnType<typeof pagamentos.getPaymentsAvailability> {
    return (await server()).getPaymentsAvailability()
}

export type { GatewayMode, PaymentGatewayId }
