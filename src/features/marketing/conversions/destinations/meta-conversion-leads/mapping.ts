import type { LeadConnection } from "@/lib/db/models/MarketingMetaConversionLeadsConnection"
import type { IMarketingConversion } from "@/lib/db/models/MarketingConversion"
import type { Configuration, Options, Stage } from "./types"
import { CHANNEL } from "./constants"

export function stagesOf(input: Configuration, options: Options): Stage[] | null {
    if (!input.formularios.length || !input.formularios.every((id) => options.formularios.some((f) => f.id === id))) return null
    const stages: Stage[] = []
    for (const entry of input.etapas) {
        const event = options.eventos.find((e) => e.id === entry.eventoId)
        if (
            !event ||
            (stages.length === 0) !== (event.acontecimento === "criacao_lead") ||
            stages.some((s) => s.acontecimento === event.acontecimento && s.referencia === event.referencia)
        )
            return null
        stages.push({ eventoId: entry.eventoId, nome: entry.nome, acontecimento: event.acontecimento, referencia: event.referencia })
    }
    return stages.length ? stages : null
}
export function sameMapping(connection: LeadConnection, available: Options) {
    const stages = stagesOf(connection, available)
    return !!stages && stages.every((e, i) => e.referencia === connection.etapas[i]?.referencia && e.acontecimento === connection.etapas[i]?.acontecimento)
}
export function stageIndex(connection: LeadConnection, fact: Pick<IMarketingConversion, "eventos" | "ocorridaEm" | "acontecimento" | "referencia">) {
    if (fact.ocorridaEm < connection.inicio) return -1
    return connection.etapas.findIndex(
        (stage) =>
            stage.acontecimento === fact.acontecimento &&
            (stage.acontecimento === "criacao_lead" || stage.referencia === fact.referencia) &&
            fact.eventos.some((event) => String(event.definitionId) === stage.eventoId),
    )
}
export const destination = (connection: LeadConnection, acaoId: string) => ({ canal: CHANNEL, conexaoId: String(connection._id), contaId: connection.datasetId, acaoId })
