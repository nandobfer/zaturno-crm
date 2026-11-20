import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Company } from "@/lib/db/models/Company"
import { GarimpeiroSettings } from "@/lib/db/models/GarimpeiroSettings"
import { loggerFor } from "@/lib/logger"
import { isGarimpeiroGlobalOn } from "@/features/ai/server/settings"
import { GARIMPEIRO_SETTINGS_EVENT } from "../constants"
import { publishGarimpeiroEvent } from "./catalog"

/**
 * Interruptor GLOBAL do Agente Garimpeiro (Integrações › Inteligência artificial › Agente Garimpeiro).
 * Desligado, o Garimpeiro para em todas as empresas; a configuração e a última classificação de cada
 * uma continuam guardadas e voltam ao religar. Campanhas já aprovadas mantêm o que foi congelado.
 */

export { isGarimpeiroGlobalOn }

/**
 * Depois de ligar/desligar o global: avisa (tempo real) as empresas ativas com o Garimpeiro ligado e,
 * ao religar, reclassifica cada uma (a base pode ter mudado enquanto ele esteve desligado).
 */
export async function onGarimpeiroGlobalChanged(enabled: boolean): Promise<void> {
    await dbConnect()
    const rows = (await GarimpeiroSettings.find({ ativo: true }).select("companyId").lean()) as Array<{ companyId: Types.ObjectId }>
    if (rows.length === 0) return
    const active = new Set(((await Company.find({ _id: { $in: rows.map((row) => row.companyId) }, ativa: true }).select("_id").lean()) as Array<{ _id: Types.ObjectId }>).map((company) => String(company._id)))
    // Import dinâmico: a classificação depende do settings-store, que depende deste interruptor.
    const { classifyCompany } = await import("./classification-service")
    for (const companyId of active) {
        try {
            if (enabled) await classifyCompany(companyId)
            await publishGarimpeiroEvent(companyId, GARIMPEIRO_SETTINGS_EVENT, {})
        } catch (error) {
            loggerFor({ module: "garimpeiro", companyId }).error({ err: error }, "[garimpeiro] Falha ao aplicar o interruptor global na empresa")
        }
    }
}
