import { BillingCheckoutIntent } from "@/lib/db/models/BillingCheckoutIntent"
import { BillingEvent } from "@/lib/db/models/BillingEvent"
import { BillingPayment } from "@/lib/db/models/BillingPayment"
import { BillingSubscription } from "@/lib/db/models/BillingSubscription"
import type { Migration } from "./index"

/**
 * Índices das coleções da cobrança (ZC-23): os únicos (`gateway + subscriptionId`, `gateway + paymentId`,
 * `gateway + eventId`) garantem a idempotência do webhook, e o TTL de 90 dias limpa os corpos dos eventos. Criados
 * explicitamente: o autoIndex do Mongoose não roda para modelos compilados antes da conexão. Não toca nas empresas
 * (`criadaPor` não é preenchido nas existentes). Idempotente.
 */
export const paymentsIntegrationMigration: Migration = {
    name: "payments-integration",
    run: async () => {
        await Promise.all([BillingSubscription.createIndexes(), BillingCheckoutIntent.createIndexes(), BillingPayment.createIndexes(), BillingEvent.createIndexes()])
    },
}
