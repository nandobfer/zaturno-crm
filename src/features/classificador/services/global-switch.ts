import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Company } from "@/lib/db/models/Company"
import { ClassificadorSettings } from "@/lib/db/models/ClassificadorSettings"
import { loggerFor } from "@/lib/logger"
import { isClassificadorGlobalOn } from "@/features/ai/server/settings"
import { CLASSIFICADOR_SETTINGS_EVENT } from "../constants"
import { publishClassificadorEvent } from "./catalog"

/**
 * Interruptor GLOBAL do Agente Classificador (Integrações › Inteligência artificial › Agente Classificador).
 * Desligado, o Classificador para em todas as empresas; a configuração e a última classificação de cada
 * uma continuam guardadas e voltam ao religar. Campanhas já aprovadas mantêm o que foi congelado.
 */

export { isClassificadorGlobalOn }

/**
 * Depois de ligar/desligar o global: avisa (tempo real) as empresas ativas com o Classificador ligado e,
 * ao religar, reclassifica cada uma (a base pode ter mudado enquanto ele esteve desligado).
 */
export async function onClassificadorGlobalChanged(enabled: boolean): Promise<void> {
    await dbConnect()
    const rows = (await ClassificadorSettings.find({ ativo: true }).select("companyId").lean()) as Array<{ companyId: Types.ObjectId }>
    if (rows.length === 0) return
    const active = new Set(((await Company.find({ _id: { $in: rows.map((row) => row.companyId) }, ativa: true }).select("_id").lean()) as Array<{ _id: Types.ObjectId }>).map((company) => String(company._id)))
    // Import dinâmico: a classificação depende do settings-store, que depende deste interruptor.
    const { classifyCompany } = await import("./classification-service")
    for (const companyId of active) {
        try {
            if (enabled) await classifyCompany(companyId)
            await publishClassificadorEvent(companyId, CLASSIFICADOR_SETTINGS_EVENT, {})
        } catch (error) {
            loggerFor({ module: "classificador", companyId }).error({ err: error }, "[classificador] Falha ao aplicar o interruptor global na empresa")
        }
    }
}
