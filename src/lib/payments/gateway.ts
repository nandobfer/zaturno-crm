import type {
    CheckoutInput,
    CheckoutRef,
    CustomerInput,
    DeliveryHeaders,
    GatewayMode,
    GatewayProduct,
    GatewayStore,
    GatewaySubscription,
    GatewayWebhook,
    NormalizedEvent,
    PaymentGatewayId,
    ProductSpec,
} from "./types"

/**
 * Contrato do gateway de pagamento. Um adapter por provedor (hoje só o AbacatePay); o fluxo de
 * assinatura, vagas, webhook e rotina só conhece esta interface.
 */
export interface PaymentGateway {
    readonly id: PaymentGatewayId
    readonly modo: GatewayMode

    // Produtos
    /** Idempotente por `externalId`: devolve o produto existente quando ele já foi criado. */
    ensureProduct(spec: ProductSpec): Promise<GatewayProduct>
    archiveProduct(productId: string): Promise<void>
    listProducts(): Promise<GatewayProduct[]>

    // Cliente (upsert pelo CNPJ, e-mail ou celular no próprio gateway)
    ensureCustomer(input: CustomerInput): Promise<{ customerId: string }>

    // Checkout de assinatura (sempre um único item)
    createSubscriptionCheckout(input: CheckoutInput): Promise<CheckoutRef>
    getSubscriptionCheckout(checkoutId: string): Promise<CheckoutRef | null>
    deleteSubscriptionCheckout(checkoutId: string): Promise<void>

    // Assinatura
    getSubscription(subscriptionId: string): Promise<GatewaySubscription | null>
    listSubscriptionsCount(): Promise<number>
    /** Troca pendente até a próxima cobrança, sem cobrança proporcional. */
    changePlan(subscriptionId: string, productId: string, quantidade: number): Promise<void>
    /** Cancela na hora no gateway. "Já cancelada" conta como sucesso. */
    cancelSubscription(subscriptionId: string): Promise<void>

    // Portal do cliente
    createPortalLink(customerId: string, checkoutId: string): Promise<{ url: string }>

    // Webhook
    registerWebhook(input: { url: string; secret: string }): Promise<GatewayWebhook>
    deleteWebhook(webhookId: string): Promise<void>
    listWebhooks(): Promise<GatewayWebhook[]>
    getStore(): Promise<GatewayStore>
}

/** Parte do contrato que não precisa de chave (verificação e leitura da entrega do webhook). */
export interface PaymentWebhookCodec {
    readonly id: PaymentGatewayId
    /** Segredo (tempo constante, contra todos os candidatos) + integridade do corpo bruto. */
    verifyDelivery(input: { rawBody: Buffer; headers: DeliveryHeaders; url: string; secrets: readonly string[] }): boolean
    /** `null` quando o corpo não é um evento reconhecível. */
    normalizeEvent(json: unknown): NormalizedEvent | null
}
