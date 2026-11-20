import type { LeadStage } from "../constants"
import type { LeadCardDto } from "../types"

/**
 * Requisito da coluna destino que precisa ser preenchido ANTES de mover (espelha a checagem do
 * servidor em `moveLead`): Convertido exige cotação aberta; sem cliente, antes é preciso vincular
 * o contato, porque cotação é sempre de um cliente.
 */
export type MoveRequirement = "vincular" | "cotacao" | null

export function moveRequirement(card: Pick<LeadCardDto, "etapa" | "clientId" | "temCotacaoAberta">, to: LeadStage): MoveRequirement {
    if (to !== "convertido" || card.etapa === "convertido" || card.temCotacaoAberta) return null
    return card.clientId ? "cotacao" : "vincular"
}
