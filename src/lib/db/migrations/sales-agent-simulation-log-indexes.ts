import { SalesAgentSimulationLog } from "@/lib/db/models/SalesAgentSimulationLog"
import type { Migration } from "./index"

/**
 * Índices do log do Simulador do Agente Atendente (ZC-70): por empresa e data, por conversa simulada e o TTL em
 * `purgeAt` (retenção da integração). Criados explicitamente: o autoIndex do Mongoose não roda para modelos compilados
 * antes da conexão. Idempotente.
 */
export const salesAgentSimulationLogIndexesMigration: Migration = {
    name: "sales-agent-simulation-log-indexes",
    run: async () => {
        await SalesAgentSimulationLog.createIndexes()
    },
}
