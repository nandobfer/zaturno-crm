/**
 * Contrato dos gateways de pagamento (ZC-23) pelo módulo `@nandobfer/integracoes/pagamentos` (ZC-71): os nomes de
 * campo e de evento do provedor ficam só no adapter do módulo. Telas e serviços de plano usam estes tipos.
 */
export type {
    BillingBusiness,
    BillingCycle,
    CancelCause,
    CheckoutInput,
    CheckoutRef,
    CheckoutStatus,
    CustomerInput,
    DeliveryHeaders,
    GatewayErrorCode,
    GatewayMode,
    GatewayProduct,
    GatewayStore,
    GatewaySubscription,
    GatewaySubscriptionStatus,
    GatewayWebhook,
    NormalizedEvent,
    NormalizedEventType,
    NormalizedPayment,
    PaymentGatewayId,
    ProductSpec,
} from "@nandobfer/integracoes/pagamentos"
export { PAYMENT_GATEWAY_IDS } from "@nandobfer/integracoes/pagamentos"
