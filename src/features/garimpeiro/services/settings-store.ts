import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { GarimpeiroSettings, type IGarimpeiroSettings } from "@/lib/db/models/GarimpeiroSettings"

/**
 * Leitura da configuração do Agente Garimpeiro da empresa (SOMENTE servidor). Empresa sem documento recebe o padrão
 * (desligado, sem critérios) gravado na primeira leitura.
 */
export async function loadGarimpeiroSettings(companyId: string): Promise<IGarimpeiroSettings> {
    await dbConnect()
    const id = new Types.ObjectId(companyId)
    const found = (await GarimpeiroSettings.findOne({ companyId: id }).lean()) as IGarimpeiroSettings | null
    if (found) return normalize(found)
    const created = (await GarimpeiroSettings.findOneAndUpdate(
        { companyId: id },
        { $setOnInsert: { companyId: id, ativo: false, criterios: [], pontuacaoMinima: null, colunaDestino: null, responsavelId: null, desqualificacao: { acao: "perdido", coluna: null }, versao: 0 } },
        { upsert: true, returnDocument: "after" },
    ).lean()) as IGarimpeiroSettings
    return normalize(created)
}

function normalize(doc: IGarimpeiroSettings): IGarimpeiroSettings {
    return {
        ...doc,
        criterios: (doc.criterios ?? []).map((item) => ({ ...item, descricao: item.descricao ?? "", arquivado: item.arquivado === true, usadoEm: item.usadoEm ?? null })),
        desqualificacao: { acao: doc.desqualificacao?.acao ?? "perdido", coluna: doc.desqualificacao?.coluna ?? null },
        versao: doc.versao ?? 0,
    }
}

export const activeCriteria = (settings: Pick<IGarimpeiroSettings, "criterios">) => settings.criterios.filter((item) => !item.arquivado)
