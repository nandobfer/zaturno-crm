/** Cobrança da assinatura dos planos e das vagas adicionais (ZC-23). Módulo PURO (usado no cliente). */

/** Mudança de assinatura, bloco de vagas, intenção de checkout ou dados de cobrança da empresa. */
export const COMPANY_BILLING_CHANGED_EVENT = "company-billing-changed"

/** Evento novo no registro de eventos do webhook (canal da integração `pagamentos`). */
export const BILLING_EVENT_RECORDED_EVENT = "billing-event-recorded"

/** Webhook registrado ou removido (canal da integração `pagamentos`). */
export const PAYMENTS_STATUS_CHANGED_EVENT = "payments-status-changed"

export const AUDIT_SUBSCRIPTION_ENTITY = "Assinatura"

export const BILLING_ERROR_CODES = {
    billingDataRequired: "BILLING_DATA_REQUIRED",
    priceChanged: "PLAN_PRICE_CHANGED",
    changeRequired: "PLAN_CHANGE_REQUIRED",
    planUnchanged: "PLAN_UNCHANGED",
    invalidPlan: "INVALID_PLAN",
    seatsUnavailable: "SEATS_UNAVAILABLE",
    cancellationSent: "CANCELLATION_ALREADY_SENT",
    gatewayUnavailable: "PAYMENT_GATEWAY_UNAVAILABLE",
    gatewayRejected: "PAYMENT_GATEWAY_REJECTED",
    noSubscription: "NO_SUBSCRIPTION",
    webhookNeedsHttps: "WEBHOOK_NEEDS_PUBLIC_HTTPS",
} as const

export const BILLING_MESSAGES = {
    gatewayUnavailable: "Não foi possível iniciar o pagamento agora. Tente novamente em instantes.",
    webhookNeedsHttps: "O webhook precisa de um endereço https público.",
    billingDataRequired: "Preencha os dados de cobrança da empresa para continuar.",
    retrying: "Não conseguimos cobrar o cartão. Atualize o cartão em Gerenciar pagamento.",
    endedByRetries: "Sua assinatura foi encerrada porque não conseguimos cobrar o cartão.",
    endedByRefund: "Sua assinatura foi encerrada por causa de um reembolso.",
    endedByDispute: "Sua assinatura foi encerrada por causa de uma contestação no cartão.",
    endedOther: "Sua assinatura foi encerrada.",
    noPermissionAnyCompany: "Você não tem permissão para assinar planos em nenhuma empresa.",
    seatsBelowUsers: "Os usuários não serão desativados, mas novos usuários ficam bloqueados enquanto o limite estiver atingido.",
    paymentProcessing: "Pagamento em processamento",
    paymentActivated: "Assinatura ativada",
    paymentNotCompleted: "Pagamento não concluído.",
} as const

/** Texto padrão do botão de assinatura dos cards de plano (integração Planos). */
export const DEFAULT_SUBSCRIBE_BUTTON_TEXT = "Assinar"
export const SUBSCRIBE_BUTTON_TEXT_MAX = 30

/** Antecedência com que a rotina cancela no gateway o que foi agendado para o fim do período. */
export const CANCEL_LEAD_MS = 24 * 60 * 60 * 1000
