import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { GarimpeiroAffinity } from "@/lib/db/models/GarimpeiroAffinity"
import { GarimpeiroSettings, type IGarimpeiroSettings } from "@/lib/db/models/GarimpeiroSettings"
import type { GarimpeiroStatusDto } from "../types"
import { toLoaded } from "./settings-store"

/**
 * Estado do Garimpeiro para as telas (menu, clientes, carteira, segmento): ligado, classes e se há par
 * afim ativo. Sem documento = desligado (não cria nada). Só exige acesso à empresa.
 */
export async function getGarimpeiroStatus(companyId: string): Promise<GarimpeiroStatusDto> {
    await dbConnect()
    const id = new Types.ObjectId(companyId)
    const doc = (await GarimpeiroSettings.findOne({ companyId: id }).lean()) as IGarimpeiroSettings | null
    const loaded = toLoaded(doc)
    const afinsAtivos = loaded.ativo ? Boolean(await GarimpeiroAffinity.exists({ companyId: id, ativo: true })) : false
    return { ativo: loaded.ativo, classes: loaded.ativo ? loaded.classes : [], afinsAtivos }
}
