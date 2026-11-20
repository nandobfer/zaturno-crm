import { Client } from "@/lib/db/models/Client"
import { IMPORTANCE_LEVELS, type ImportanceLevel } from "@/features/client-importance/constants"
import { shiftDay } from "@/features/agenda/utils/brasilia-time"
import { brasiliaDay, brasiliaDayStart } from "@/features/offers/constants"
import { cycleLevel } from "@/features/visits/utils/visit-cycle"
import { brDayMonth, plural } from "../utils/alert-time"
import { RULE_LIMIT, idOf, type AlertOccurrence, type RuleContext } from "./types"

/**
 * Visita atrasada (D2, ciclo da #51): cliente com vendedor cuja última visita (ou, nunca visitado, a
 * entrada na base) passou do ciclo pela Importância há pelo menos N dias (N = 0: assim que vence).
 * Ocorrência = cliente + última visita: o check-out abre a próxima.
 */
export async function overdueVisits({ companyId, prazo: dias, now, ciclo }: RuleContext): Promise<AlertOccurrence[]> {
    const today = brasiliaDay(now)
    const extra = Math.max(dias, 1)
    // Início do dia seguinte ao último dia que ainda deixa o cliente atrasado no nível.
    const limit = (level: ImportanceLevel) => brasiliaDayStart(shiftDay(today, -(ciclo[level] + extra) + 1))
    const late = (level: ImportanceLevel) => ({ $or: [{ ultimaVisitaEm: { $lt: limit(level) } }, { ultimaVisitaEm: null, createdAt: { $lt: limit(level) } }] })
    const clients = await Client.find({
        companyId,
        vendedorId: { $ne: null },
        $or: IMPORTANCE_LEVELS.map((level) => ({
            $and: [level === "sem_compra" ? { $or: [{ "importancia.nivel": "sem_compra" }, { importancia: null }] } : { "importancia.nivel": level }, late(level)],
        })),
    })
        .select({ razaoSocial: 1, nomeFantasia: 1, vendedorId: 1, filialId: 1, ultimaVisitaEm: 1, importancia: 1, createdAt: 1 })
        .sort({ _id: 1 })
        .limit(RULE_LIMIT)
        .lean()
    return clients.map((client) => {
        const prazoDias = ciclo[cycleLevel(client.importancia?.nivel)]
        const base = client.ultimaVisitaEm ?? (client as { createdAt?: Date }).createdAt ?? now
        const vencidaEm = brasiliaDayStart(shiftDay(brasiliaDay(base), prazoDias + 1))
        return {
            chave: `${client._id}:${client.ultimaVisitaEm ? new Date(client.ultimaVisitaEm).toISOString() : "nunca"}`,
            responsavelId: idOf(client.vendedorId),
            filialId: idOf(client.filialId),
            ref: { tipo: "client", id: String(client._id), clientId: String(client._id), leadId: null },
            titulo: client.nomeFantasia || client.razaoSocial,
            porque: client.ultimaVisitaEm
                ? `A última visita foi em ${brDayMonth(client.ultimaVisitaEm)}, o ciclo deste cliente é de ${plural(prazoDias, "dia", "dias")} e a visita venceu em ${brDayMonth(vencidaEm)}.`
                : `O cliente nunca foi visitado, está na base desde ${brDayMonth(base)} e o ciclo dele é de ${plural(prazoDias, "dia", "dias")}.`,
            problemaDesde: vencidaEm,
        }
    })
}
