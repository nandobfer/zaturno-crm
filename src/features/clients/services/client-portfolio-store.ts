import { Types } from "mongoose"
import { SYSTEM_USER } from "@/lib/db/plugins/audit.plugin"
import { portfolioHistoryEntry, type PortfolioEvent } from "../utils/client-portfolio-history"

const toId = (value: string | null) => (value && Types.ObjectId.isValid(value) && value !== SYSTEM_USER ? new Types.ObjectId(value) : null)

/**
 * `$push` do Histórico da carteira para gravar junto da troca do dono (no mesmo update); vazio quando
 * o dono não muda. `porId` do sistema fica nulo.
 */
export function portfolioPush(input: { before: string | null; after: string | null; evento: PortfolioEvent; porId: string | null; now: Date; dias?: number | null }): { $push?: { carteiraHistorico: Record<string, unknown> } } {
    const entry = portfolioHistoryEntry(input)
    if (!entry) return {}
    return { $push: { carteiraHistorico: { de: toId(entry.de), para: toId(entry.para), em: entry.em, evento: entry.evento, porId: toId(entry.porId), ...(entry.dias ? { dias: entry.dias } : {}) } } }
}
