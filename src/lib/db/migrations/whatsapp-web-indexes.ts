import { WhatsAppWebHistorySync, WhatsAppWebInstance, WhatsAppWebSeenEvent } from "@/lib/db/models/WhatsAppWebInstance"
import type { Migration } from "./index"

/**
 * Índices do WhatsApp Web (ZC-47): nome único da instância na Evolution, TTL dos eventos vistos e a sincronização de
 * histórico única ativa por instância. Criados explicitamente: o autoIndex do Mongoose não roda para modelos compilados
 * antes da conexão. Idempotente.
 */
export const whatsappWebIndexesMigration: Migration = {
    name: "whatsapp-web-indexes",
    run: async () => {
        await WhatsAppWebInstance.createIndexes()
        await WhatsAppWebSeenEvent.createIndexes()
        await WhatsAppWebHistorySync.createIndexes()
    },
}
