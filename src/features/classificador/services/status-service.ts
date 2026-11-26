import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { ClassificadorAffinity } from "@/lib/db/models/ClassificadorAffinity"
import { ClassificadorSettings, type IClassificadorSettings } from "@/lib/db/models/ClassificadorSettings"
import type { ClassificadorStatusDto } from "../types"
import { toLoaded } from "./settings-store"

/**
 * Estado do Classificador para as telas (menu, clientes, carteira, segmento): ligado, classes e se há par
 * afim ativo. Sem documento = desligado (não cria nada). Só exige acesso à empresa.
 */
export async function getClassificadorStatus(companyId: string): Promise<ClassificadorStatusDto> {
    await dbConnect()
    const id = new Types.ObjectId(companyId)
    const doc = (await ClassificadorSettings.findOne({ companyId: id }).lean()) as IClassificadorSettings | null
    const loaded = toLoaded(doc)
    const afinsAtivos = loaded.ativo ? Boolean(await ClassificadorAffinity.exists({ companyId: id, ativo: true })) : false
    return { ativo: loaded.ativo, classes: loaded.ativo ? loaded.classes : [], afinsAtivos }
}
