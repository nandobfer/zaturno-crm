import type { Types } from "mongoose"
import { MarketingConversion } from "@/lib/db/models/MarketingConversion"
import { observeStageMark, type StageMark } from "@/lib/analytics/metrics"
import { loggerFor } from "@/lib/logger"

export async function mark(companyId: Types.ObjectId, id: Types.ObjectId, marker: StageMark | "falhou") {
    try {
        let current: Types.ObjectId | null = id
        while (current) {
            const changed = await MarketingConversion.findOneAndUpdate(
                { _id: current, companyId, consolidadaEm: null, marcosFormulario: { $ne: marker, ...(marker === "aceito" ? { $all: ["elegivel"] } : {}) } },
                { $addToSet: { marcosFormulario: marker } },
                { returnDocument: "after" },
            ).lean<{ marcosFormulario: string[] }>()
            if (changed) {
                if (marker !== "falhou") observeStageMark(marker)
                if (marker === "aceito" && changed.marcosFormulario.includes("falhou")) await mark(companyId, current, "recuperado")
                return
            }
            const row: { consolidadaEm: Types.ObjectId | null } | null = await MarketingConversion.findOne({ _id: current, companyId }, "consolidadaEm").lean()
            current = row?.consolidadaEm ?? null
        }
    } catch {
        loggerFor({ companyId: String(companyId), module: "marketing" }).warn("Não foi possível medir o estágio da Meta")
    }
}
