import { Client } from "@/lib/db/models/Client"
import { GarimpeiroProspect } from "@/lib/db/models/GarimpeiroProspect"
import { GarimpeiroReason } from "@/lib/db/models/GarimpeiroReason"
import { GarimpeiroRun } from "@/lib/db/models/GarimpeiroRun"
import { GarimpeiroSettings } from "@/lib/db/models/GarimpeiroSettings"
import { Lead } from "@/lib/db/models/Lead"
import type { Migration } from "./index"

/**
 * Índices do Agente Garimpeiro (ZC-50): configuração única por empresa, a fila (uma execução pendente por empresa),
 * motivos, empresas já avaliadas e os leads desqualificados. Criados explicitamente: o autoIndex do Mongoose não roda
 * para modelos compilados antes da conexão. Idempotente.
 */
export const garimpeiroIndexesMigration: Migration = {
    name: "garimpeiro-indexes",
    run: async () => {
        await Promise.all([GarimpeiroSettings.createIndexes(), GarimpeiroRun.createIndexes(), GarimpeiroReason.createIndexes(), GarimpeiroProspect.createIndexes()])
        await Promise.all([Lead.createIndexes(), Client.createIndexes()])
    },
}
