import type { PaymentGateway, PaymentWebhookCodec } from "../gateway"
import { GatewayError, isGatewayError } from "../errors"
import type { BillingCycle, CheckoutRef, CheckoutStatus, GatewayMode, GatewayProduct, GatewaySubscription, GatewayWebhook } from "../types"
import { createAbacateClient, type AbacateFetch } from "./client"
import { cycleOf, normalizeAbacateEvent } from "./events"
import { verifyAbacateDelivery } from "./signature"

/**
 * Adapter AbacatePay (API v2) do contrato `PaymentGateway`. Único lugar com nomes de campo, rotas e
 * regras do provedor; as fontes de cada regra estão em `aicontext/modules/payments.md`.
 */

/** Eventos assinados pelo webhook do Zaturno (só assinatura; `checkout.*` seria duplicado). */
export const ABACATEPAY_WEBHOOK_EVENTS = [
    "subscription.completed",
    "subscription.trial_started",
    "subscription.renewed",
    "subscription.payment_failed",
    "subscription.plan_changed",
    "subscription.cancelled",
] as const

/** Modo pela chave: `abc_dev_…` = Modo Teste, `abc_prod_…` = produção. */
export function abacateModeFromKey(apiKey: string): GatewayMode | null {
    if (apiKey.startsWith("abc_dev_")) return "teste"
    if (apiKey.startsWith("abc_prod_")) return "producao"
    return null
}

interface RawProduct {
    id: string
    externalId: string
    name: string
    price: number
    cycle?: string | null
    status?: string
}

interface RawBilling {
    id: string
    url: string
    status?: string
}

interface RawSubscription {
    id: string
    checkoutId?: string | null
    customerId: string
    amount: number
    status?: string
    createdAt: string
    currentPeriodStart?: string | null
    currentPeriodEnd?: string | null
    nextChargeAt?: string | null
}

interface RawWebhook {
    id: string
    endpoint: string
}

const CYCLE: Record<BillingCycle, string> = { mensal: "MONTHLY", anual: "ANNUALLY" }

function toProduct(raw: RawProduct): GatewayProduct {
    return {
        productId: raw.id,
        externalId: raw.externalId,
        nome: raw.name,
        precoCentavos: raw.price,
        ciclo: cycleOf(raw.cycle),
        ativo: raw.status !== "ARCHIVED",
    }
}

function checkoutStatus(status: string | undefined): CheckoutStatus {
    if (status === "PENDING") return "pendente"
    if (status === "PAID") return "pago"
    return "outro"
}

function toCheckout(raw: RawBilling): CheckoutRef {
    return { checkoutId: raw.id, url: raw.url, status: checkoutStatus(raw.status) }
}

function parseDate(value: string | null | undefined): Date | null {
    if (!value) return null
    const d = new Date(value)
    return Number.isNaN(d.getTime()) ? null : d
}

function toSubscription(raw: RawSubscription): GatewaySubscription {
    return {
        subscriptionId: raw.id,
        checkoutId: raw.checkoutId ?? null,
        customerId: raw.customerId,
        status: raw.status === "CANCELLED" ? "cancelada" : raw.status === "PENDING" ? "pendente" : "ativa",
        valorCentavos: raw.amount,
        criadaEm: parseDate(raw.createdAt) ?? new Date(),
        periodoInicio: parseDate(raw.currentPeriodStart),
        periodoFim: parseDate(raw.currentPeriodEnd),
        proximaCobranca: parseDate(raw.nextChargeAt),
    }
}

function listOf<T>(data: unknown): T[] {
    if (Array.isArray(data)) return data as T[]
    const nested = (data as { data?: unknown } | null)?.data
    return Array.isArray(nested) ? (nested as T[]) : []
}

export function createAbacatePayGateway(apiKey: string, modo: GatewayMode, fetcher?: AbacateFetch): PaymentGateway {
    const request = createAbacateClient(apiKey, fetcher)

    async function getProductByExternalId(externalId: string): Promise<GatewayProduct | null> {
        try {
            const raw = await request<RawProduct>({ method: "GET", path: "/products/get", query: { externalId } })
            return raw?.id ? toProduct(raw) : null
        } catch (error) {
            if (isGatewayError(error) && error.code === "not_found") return null
            throw error
        }
    }

    return {
        id: "abacatepay",
        modo,

        async ensureProduct(spec) {
            try {
                const raw = await request<RawProduct>({
                    method: "POST",
                    path: "/products/create",
                    body: {
                        externalId: spec.externalId,
                        name: spec.nome,
                        description: spec.descricao,
                        price: spec.precoCentavos,
                        currency: "BRL",
                        cycle: CYCLE[spec.ciclo],
                    },
                })
                return toProduct(raw)
            } catch (error) {
                // Idempotência: o externalId já existe na loja → reaproveita o produto criado antes.
                if (isGatewayError(error) && error.code === "rejected" && /externalId already exists/i.test(error.detalhe ?? "")) {
                    const existing = await getProductByExternalId(spec.externalId)
                    if (existing) return existing
                }
                throw error
            }
        },

        async archiveProduct(productId) {
            try {
                await request({ method: "POST", path: "/products/delete", query: { id: productId } })
            } catch (error) {
                if (isGatewayError(error) && error.code === "not_found") return
                throw error
            }
        },

        async listProducts() {
            const data = await request<unknown>({ method: "GET", path: "/products/list", query: { limit: 100 } })
            return listOf<RawProduct>(data).map(toProduct)
        },

        async ensureCustomer(input) {
            const raw = await request<{ id: string }>({
                method: "POST",
                path: "/customers/create",
                body: { email: input.email, name: input.razaoSocial, cellphone: input.celular, taxId: input.cnpj },
            })
            return { customerId: raw.id }
        },

        async createSubscriptionCheckout(input) {
            const raw = await request<RawBilling>({
                method: "POST",
                path: "/subscriptions/create",
                body: {
                    // Sempre exatamente um item (o schema declara maxItems: 1).
                    items: [{ id: input.productId, quantity: input.quantidade }],
                    customerId: input.customerId,
                    externalId: input.externalId,
                    metadata: input.metadata,
                    methods: ["CARD"],
                    retryPolicy: { maxRetry: 3, retryEvery: 1 },
                    completionUrl: input.completionUrl,
                    returnUrl: input.returnUrl,
                },
            })
            return toCheckout(raw)
        },

        async getSubscriptionCheckout(checkoutId) {
            try {
                const raw = await request<RawBilling>({ method: "GET", path: "/subscriptions/checkouts/get", query: { id: checkoutId } })
                return raw?.id ? toCheckout(raw) : null
            } catch (error) {
                if (isGatewayError(error) && error.code === "not_found") return null
                throw error
            }
        },

        async deleteSubscriptionCheckout(checkoutId) {
            try {
                await request({ method: "POST", path: "/subscriptions/checkouts/delete", query: { id: checkoutId } })
            } catch (error) {
                if (isGatewayError(error) && error.code === "not_found") return
                throw error
            }
        },

        async getSubscription(subscriptionId) {
            try {
                const raw = await request<RawSubscription>({ method: "GET", path: "/subscriptions/get", query: { id: subscriptionId } })
                return raw?.id ? toSubscription(raw) : null
            } catch (error) {
                if (isGatewayError(error) && error.code === "not_found") return null
                throw error
            }
        },

        async listSubscriptionsCount() {
            const data = await request<unknown>({ method: "GET", path: "/subscriptions/list", query: { limit: 100 } })
            return listOf<RawSubscription>(data).length
        },

        async changePlan(subscriptionId, productId, quantidade) {
            await request({ method: "POST", path: "/subscriptions/change-plan", body: { id: subscriptionId, productId, quantity: quantidade } })
        },

        async cancelSubscription(subscriptionId) {
            try {
                await request({ method: "POST", path: "/subscriptions/cancel", body: { id: subscriptionId } })
            } catch (error) {
                // "Subscription doesn't exists or not active." = já cancelada: conta como sucesso.
                if (isGatewayError(error) && (error.code === "not_found" || /not active/i.test(error.detalhe ?? ""))) return
                throw error
            }
        },

        async createPortalLink(customerId, checkoutId) {
            const raw = await request<{ url: string }>({ method: "POST", path: "/customer-portal/create", body: { customerId, checkoutId } })
            if (!raw?.url) throw new GatewayError("rejected", { detalhe: "O portal não devolveu o link", rota: "/customer-portal/create" })
            return { url: raw.url }
        },

        async registerWebhook({ url, secret }) {
            const raw = await request<RawWebhook>({
                method: "POST",
                path: "/webhooks/create",
                body: { name: "Zaturno CRM", endpoint: url, secret, events: ABACATEPAY_WEBHOOK_EVENTS },
            })
            return { webhookId: raw.id, url: raw.endpoint ?? url }
        },

        async deleteWebhook(webhookId) {
            try {
                await request({ method: "POST", path: "/webhooks/delete", query: { id: webhookId } })
            } catch (error) {
                if (isGatewayError(error) && error.code === "not_found") return
                throw error
            }
        },

        async listWebhooks(): Promise<GatewayWebhook[]> {
            const data = await request<unknown>({ method: "GET", path: "/webhooks/list", query: { limit: 100 } })
            return listOf<RawWebhook>(data).map((raw) => ({ webhookId: raw.id, url: raw.endpoint }))
        },

        async getStore() {
            const raw = await request<{ name?: string | null }>({ method: "GET", path: "/stores/get" })
            return { nome: raw?.name ?? null }
        },
    }
}

export const abacatePayWebhookCodec: PaymentWebhookCodec = {
    id: "abacatepay",
    verifyDelivery: verifyAbacateDelivery,
    normalizeEvent: normalizeAbacateEvent,
}
