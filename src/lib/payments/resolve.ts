import { DomainError } from "@/lib/auth/company-route"
import { dbConnect } from "@/lib/db"
import { BillingGatewayState, gatewayStateId, type IBillingGatewayState } from "@/lib/db/models/BillingGatewayState"
import { getIntegration } from "@/lib/integrations/config"
import { logger } from "@/lib/logger"
import { abacatePayWebhookCodec, abacateModeFromKey, createAbacatePayGateway } from "./abacatepay"
import { REQUIRED_KEY_PERMISSIONS as ABACATEPAY_KEY_PERMISSIONS } from "./abacatepay/client"
import type { PaymentGateway, PaymentWebhookCodec } from "./gateway"
import type { GatewayMode, PaymentGatewayId } from "./types"

/**
 * Ponto ÚNICO de resolução do gateway (ZC-23): lê a integração "Pagamentos" (gateway, modo e a chave do
 * modo) e o estado do webhook. Quem cobra chama `requirePaymentGateway`; as telas usam
 * `getPaymentsAvailability`, que nunca lança.
 */

export const PAYMENTS_NOT_CONFIGURED = "PAYMENTS_NOT_CONFIGURED"
export const PAYMENTS_NOT_CONFIGURED_MESSAGE = "O pagamento não está disponível no momento."

export interface PaymentsSettings {
    gatewayId: PaymentGatewayId | null
    modo: GatewayMode
    apiKey: string | null
    /** A chave do modo é do mesmo ambiente (`abc_dev_` no Modo Teste, `abc_prod_` em Produção). */
    keyMatchesMode: boolean
    webhookSecret: string | null
    webhookSecretAnterior: string | null
    webhook: Pick<IBillingGatewayState, "webhookId" | "webhookUrl" | "registradoEm" | "webhookAnteriorId"> | null
}

export function secretKeysForMode(modo: GatewayMode) {
    return modo === "producao"
        ? { apiKey: "apiKeyProducao", atual: "webhookSecretProducao", anterior: "webhookSecretAnteriorProducao" } as const
        : { apiKey: "apiKeyTeste", atual: "webhookSecretTeste", anterior: "webhookSecretAnteriorTeste" } as const
}

export async function loadPaymentsSettings(): Promise<PaymentsSettings> {
    const { values } = await getIntegration("pagamentos")
    const modo: GatewayMode = values.modo === "producao" ? "producao" : "teste"
    const keys = secretKeysForMode(modo)
    const gatewayId: PaymentGatewayId | null = values.gateway === "abacatepay" ? "abacatepay" : null
    const apiKey = values[keys.apiKey]?.trim() || null
    let webhook: PaymentsSettings["webhook"] = null
    if (gatewayId) {
        await dbConnect()
        webhook = await BillingGatewayState.findById(gatewayStateId(gatewayId, modo)).lean()
    }
    return {
        gatewayId,
        modo,
        apiKey,
        keyMatchesMode: apiKey !== null && abacateModeFromKey(apiKey) === modo,
        webhookSecret: values[keys.atual]?.trim() || null,
        webhookSecretAnterior: values[keys.anterior]?.trim() || null,
        webhook: webhook ? { webhookId: webhook.webhookId, webhookUrl: webhook.webhookUrl, registradoEm: webhook.registradoEm, webhookAnteriorId: webhook.webhookAnteriorId } : null,
    }
}

function notConfigured(): DomainError {
    return new DomainError(409, PAYMENTS_NOT_CONFIGURED_MESSAGE, PAYMENTS_NOT_CONFIGURED)
}

export function buildGateway(gatewayId: PaymentGatewayId, apiKey: string, modo: GatewayMode): PaymentGateway {
    switch (gatewayId) {
        case "abacatepay":
            return createAbacatePayGateway(apiKey, modo)
    }
}

/** Gateway usado como referência quando a integração está em "Nenhum" (endereço esperado do webhook, produtos). */
export const DEFAULT_PAYMENT_GATEWAY: PaymentGatewayId = "abacatepay"

/** Nome do gateway para as telas. */
export function gatewayLabel(gatewayId: PaymentGatewayId): string {
    switch (gatewayId) {
        case "abacatepay":
            return "AbacatePay"
    }
}

/** Permissões que a chave de API do gateway precisa ter (lista exibida na tela da integração). */
export function requiredKeyPermissions(gatewayId: PaymentGatewayId): readonly string[] {
    switch (gatewayId) {
        case "abacatepay":
            return ABACATEPAY_KEY_PERMISSIONS
    }
}

export function webhookCodecOf(gatewayId: PaymentGatewayId): PaymentWebhookCodec {
    switch (gatewayId) {
        case "abacatepay":
            return abacatePayWebhookCodec
    }
}

/** A integração está pronta para cobrar (gateway, chave do modo e, para cobrar de verdade, webhook)? */
export function isPaymentsReady(settings: PaymentsSettings, options: { requireWebhook: boolean }): boolean {
    if (!settings.gatewayId || !settings.apiKey || !settings.keyMatchesMode) return false
    if (options.requireWebhook && !(settings.webhook?.webhookId && settings.webhookSecret)) return false
    return true
}

/**
 * Gateway pronto para uso. Por padrão exige o webhook registrado: sem ele nenhum pagamento seria ativado.
 * A sincronização de produtos (admin) passa `requireWebhook: false`.
 */
export async function requirePaymentGateway(options: { requireWebhook?: boolean } = {}): Promise<{ gateway: PaymentGateway; settings: PaymentsSettings }> {
    const settings = await loadPaymentsSettings()
    if (!isPaymentsReady(settings, { requireWebhook: options.requireWebhook !== false })) throw notConfigured()
    return { gateway: buildGateway(settings.gatewayId!, settings.apiKey!, settings.modo), settings }
}

export interface PaymentsAvailability {
    disponivel: boolean
    gateway: PaymentGatewayId | null
    modo: GatewayMode
}

/** Disponibilidade para as telas (botões de assinar, vagas, cancelar e portal). Nunca lança. */
export async function getPaymentsAvailability(): Promise<PaymentsAvailability> {
    try {
        const settings = await loadPaymentsSettings()
        return { disponivel: isPaymentsReady(settings, { requireWebhook: true }), gateway: settings.gatewayId, modo: settings.modo }
    } catch (error) {
        logger.warn({ err: error instanceof Error ? error.message : error }, "[payments] Disponibilidade do pagamento indisponível")
        return { disponivel: false, gateway: null, modo: "teste" }
    }
}
