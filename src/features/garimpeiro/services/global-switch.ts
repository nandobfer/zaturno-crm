import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { GarimpeiroSettings } from "@/lib/db/models/GarimpeiroSettings"
import { loggerFor } from "@/lib/logger"
import { GARIMPEIRO_SETTINGS_EVENT } from "../constants"
import { publishGarimpeiroEvent } from "./events"

/**
 * Interruptor GLOBAL do Agente Garimpeiro (Integrações › Inteligência artificial › Agente Garimpeiro, ZC-50). Desligado,
 * nenhuma empresa garimpa: o turno em curso termina, os da fila são recusados no claim e os próximos ciclos não
 * enfileiram. A configuração de cada empresa fica guardada e volta ao religar. Aqui só avisamos as telas das empresas.
 */
export async function onGarimpeiroGlobalChanged(): Promise<void> {
    await dbConnect()
    const rows = (await GarimpeiroSettings.find({}).select("companyId").lean()) as Array<{ companyId: Types.ObjectId }>
    for (const row of rows) {
        const companyId = String(row.companyId)
        try {
            await publishGarimpeiroEvent(companyId, GARIMPEIRO_SETTINGS_EVENT, {})
        } catch (error) {
            loggerFor({ module: "garimpeiro", companyId }).warn({ err: error }, "[garimpeiro] Falha ao avisar a empresa da troca do interruptor global")
        }
    }
}
