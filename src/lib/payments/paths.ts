import type { PaymentGatewayId } from "./types"

/** Rota pública do webhook de cada gateway (`src/app/api/webhooks/payments/<gateway>`). */
export function paymentsWebhookPath(gateway: PaymentGatewayId): string {
    return `/api/webhooks/payments/${gateway}`
}
