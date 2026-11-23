/**
 * Tipos internos do contrato de gateway de pagamento (ZC-23).
 *
 * Nada aqui conhece o provedor: nomes de campo, envelope, nomes de evento e regras do AbacatePay
 * ficam só em `src/lib/payments/abacatepay/`. Telas e serviços de plano usam estes tipos.
 */

export const PAYMENT_GATEWAY_IDS = ["abacatepay"] as const
export type PaymentGatewayId = (typeof PAYMENT_GATEWAY_IDS)[number]

/** Modo Teste (chaves, produtos, clientes e webhooks de teste) ou produção. */
export type GatewayMode = "teste" | "producao"

export type BillingCycle = "mensal" | "anual"

export interface ProductSpec {
    externalId: string
    nome: string
    descricao: string
    precoCentavos: number
    ciclo: BillingCycle
}

export interface GatewayProduct {
    productId: string
    externalId: string
    nome: string
    precoCentavos: number
    ciclo: BillingCycle | null
    ativo: boolean
}

export interface CustomerInput {
    razaoSocial: string
    /** Só dígitos. */
    cnpj: string
    email: string
    /** Só dígitos (DDD + número). */
    celular: string
}

export interface CheckoutInput {
    productId: string
    quantidade: number
    customerId: string
    externalId: string
    metadata: Record<string, string | number>
    completionUrl: string
    returnUrl: string
}

export type CheckoutStatus = "pendente" | "pago" | "outro"

export interface CheckoutRef {
    checkoutId: string
    url: string
    status: CheckoutStatus
}

export type GatewaySubscriptionStatus = "ativa" | "cancelada" | "pendente"

export interface GatewaySubscription {
    subscriptionId: string
    checkoutId: string | null
    customerId: string
    status: GatewaySubscriptionStatus
    valorCentavos: number
    criadaEm: Date
    periodoInicio: Date | null
    periodoFim: Date | null
    proximaCobranca: Date | null
}

export interface GatewayWebhook {
    webhookId: string
    url: string
}

export interface GatewayStore {
    nome: string | null
}

export type NormalizedEventType =
    | "contratada"
    | "renovada"
    | "cobranca_falhou"
    | "troca_pendente"
    | "troca_aplicada"
    | "cancelada"
    | "ignorado"

/** Causa normalizada do cancelamento. */
export type CancelCause = "por_nos" | "portal_fim_ciclo" | "reembolso" | "contestacao" | "retentativas_esgotadas" | "outro"

export type BillingBusiness = "plano" | "vagas"

export interface NormalizedPayment {
    paymentId: string
    valorCentavos: number
    pagoEm: Date
    aprovado: boolean
}

export interface NormalizedEvent {
    eventId: string
    /** Nome do evento como chegou (só para exibição no registro de eventos). */
    eventoBruto: string
    tipo: NormalizedEventType
    /** Motivo de `ignorado`. */
    motivoIgnorado?: string
    modo: GatewayMode
    /** Data de atualização da assinatura no payload (ordem dos eventos). */
    ocorridoEm: Date
    subscriptionId: string | null
    subscriptionStatus: GatewaySubscriptionStatus | null
    valorCentavos: number | null
    ciclo: BillingCycle | null
    /** Contratação da assinatura (âncora do período). */
    assinaturaCriadaEm: Date | null
    customerId: string | null
    checkoutId: string | null
    checkoutExternalId: string | null
    quantidade: number | null
    metadata: Record<string, unknown> | null
    negocio: BillingBusiness | null
    pagamento: NormalizedPayment | null
    periodoInicio: Date | null
    periodoFim: Date | null
    proximaCobranca: Date | null
    causa: CancelCause | null
    /** Cancelamento que só vale no fim do ciclo pago (portal). */
    cancelaNoFimDoCiclo: boolean
    canceladaEm: Date | null
    /** Novo valor da troca pendente. */
    trocaValorCentavos: number | null
}

export type GatewayErrorCode =
    | "invalid_key"
    | "expired_key"
    | "insufficient_permissions"
    | "version_mismatch"
    | "rate_limited"
    | "unavailable"
    | "rejected"
    | "not_found"

export interface DeliveryHeaders {
    get(name: string): string | null
}
