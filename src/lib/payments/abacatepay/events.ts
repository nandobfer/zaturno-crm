import type { BillingBusiness, BillingCycle, CancelCause, GatewaySubscriptionStatus, NormalizedEvent, NormalizedEventType } from "../types"

/**
 * Normalização dos eventos `subscription.*` do AbacatePay (`/pages/webhooks/events/subscriptions`).
 * O payload NÃO é validado com schema rígido (campos novos podem surgir): só os campos usados são lidos,
 * com tolerância a ausência. `checkout.*` e eventos desconhecidos viram `ignorado`.
 */

type Json = Record<string, unknown>

function obj(value: unknown): Json | null {
    return value && typeof value === "object" && !Array.isArray(value) ? (value as Json) : null
}

function str(value: unknown): string | null {
    return typeof value === "string" && value.length > 0 ? value : null
}

function num(value: unknown): number | null {
    return typeof value === "number" && Number.isFinite(value) ? value : null
}

function date(value: unknown): Date | null {
    const text = str(value)
    if (!text) return null
    const parsed = new Date(text)
    return Number.isNaN(parsed.getTime()) ? null : parsed
}

const EVENT_TYPES: Record<string, NormalizedEventType> = {
    "subscription.completed": "contratada",
    // Não há teste grátis no Zaturno (D19): tratado como contratação só por segurança.
    "subscription.trial_started": "contratada",
    "subscription.renewed": "renovada",
    "subscription.payment_failed": "cobranca_falhou",
    "subscription.cancelled": "cancelada",
}

export function cycleOf(frequency: unknown): BillingCycle | null {
    if (frequency === "MONTHLY") return "mensal"
    if (frequency === "ANNUALLY") return "anual"
    return null
}

function statusOf(value: unknown): GatewaySubscriptionStatus | null {
    if (value === "ACTIVE") return "ativa"
    if (value === "CANCELLED") return "cancelada"
    if (value === "PENDING") return "pendente"
    return null
}

/** `cancelledDueTo` → causa normalizada (o momento em que vale sai de `cancelPolicy`, em `cancelaNoFimDoCiclo`). */
export function cancelCauseOf(dueTo: unknown): CancelCause {
    const text = typeof dueTo === "string" ? dueTo.trim() : null
    if (!text) return "por_nos"
    if (text.startsWith("Cancelada pelo reembolso")) return "reembolso"
    if (text.startsWith("Cancelada pelo cliente no portal")) return "portal_fim_ciclo"
    if (text === "dispute_opened") return "contestacao"
    if (text === "max_payment_retries_exceeded") return "retentativas_esgotadas"
    return "outro"
}

function businessOf(metadata: Json | null): BillingBusiness | null {
    const tipo = metadata?.tipo
    return tipo === "plano" || tipo === "vagas" ? tipo : null
}

function ignored(eventId: string, eventoBruto: string, devMode: boolean, motivo: string): NormalizedEvent {
    return {
        eventId,
        eventoBruto,
        tipo: "ignorado",
        motivoIgnorado: motivo,
        modo: devMode ? "teste" : "producao",
        ocorridoEm: new Date(),
        subscriptionId: null,
        subscriptionStatus: null,
        valorCentavos: null,
        ciclo: null,
        assinaturaCriadaEm: null,
        customerId: null,
        checkoutId: null,
        checkoutExternalId: null,
        quantidade: null,
        metadata: null,
        negocio: null,
        pagamento: null,
        periodoInicio: null,
        periodoFim: null,
        proximaCobranca: null,
        causa: null,
        cancelaNoFimDoCiclo: false,
        canceladaEm: null,
        trocaValorCentavos: null,
    }
}

export function normalizeAbacateEvent(json: unknown): NormalizedEvent | null {
    const root = obj(json)
    if (!root) return null
    const eventId = str(root.id)
    const eventoBruto = str(root.event)
    if (!eventId || !eventoBruto) return null
    const devMode = root.devMode === true

    if (root.apiVersion !== undefined && root.apiVersion !== 2) return ignored(eventId, eventoBruto, devMode, "Versão do webhook não suportada")
    if (eventoBruto.startsWith("checkout.")) return ignored(eventId, eventoBruto, devMode, "Evento de checkout (a assinatura é tratada pelos eventos subscription.*)")

    const data = obj(root.data)
    const subscription = obj(data?.subscription)
    let tipo: NormalizedEventType | undefined = EVENT_TYPES[eventoBruto]
    if (eventoBruto === "subscription.plan_changed") {
        tipo = data?.status === "PENDING" || str(data?.pendingUpdateId) ? "troca_pendente" : "troca_aplicada"
    }
    if (!tipo || !data || !subscription) return ignored(eventId, eventoBruto, devMode, "Evento não tratado")

    const checkout = obj(data.checkout)
    const payment = obj(data.payment)
    const customer = obj(data.customer)
    const metadata = obj(checkout?.metadata)
    const items = Array.isArray(checkout?.items) ? (checkout?.items as unknown[]) : []
    const firstItem = obj(items[0])
    const status = statusOf(subscription.status)
    const paymentStatus = str(payment?.status)
    const paidAt = date(payment?.createdAt)

    return {
        eventId,
        eventoBruto,
        tipo,
        modo: devMode ? "teste" : "producao",
        ocorridoEm: date(subscription.updatedAt) ?? date(root.createdAt) ?? new Date(),
        subscriptionId: str(subscription.id),
        subscriptionStatus: status,
        valorCentavos: num(subscription.amount),
        ciclo: cycleOf(subscription.frequency),
        assinaturaCriadaEm: date(subscription.createdAt),
        customerId: str(customer?.id) ?? str(checkout?.customerId),
        checkoutId: str(checkout?.id),
        checkoutExternalId: str(checkout?.externalId),
        quantidade: num(firstItem?.quantity),
        metadata,
        negocio: businessOf(metadata),
        pagamento:
            payment && str(payment.id) && paidAt
                ? {
                      paymentId: str(payment.id) as string,
                      valorCentavos: num(payment.paidAmount) ?? num(payment.amount) ?? 0,
                      pagoEm: paidAt,
                      aprovado: paymentStatus === "APPROVED" || paymentStatus === "PAID",
                  }
                : null,
        periodoInicio: date(subscription.currentPeriodStart),
        periodoFim: date(subscription.currentPeriodEnd),
        proximaCobranca: date(subscription.nextChargeAt),
        causa: tipo === "cancelada" ? cancelCauseOf(subscription.cancelledDueTo) : null,
        cancelaNoFimDoCiclo: subscription.cancelPolicy === "NEXT_CYCLE",
        canceladaEm: date(subscription.canceledAt),
        trocaValorCentavos: tipo === "troca_pendente" ? num(data.newAmount) : null,
    }
}
