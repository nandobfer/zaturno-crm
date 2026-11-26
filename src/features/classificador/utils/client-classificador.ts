import { Types } from "mongoose"
import { NO_CLASS, REPURCHASE_STATUSES, type RepurchaseStatus } from "../constants"
import type { ClientClassificadorBadgeDto, ClassificadorClassDto } from "../types"

/** Selo e filtros do Classificador sobre o que a classificação gravou no cliente (SOMENTE servidor). */

export interface StoredClientClassificador {
    classeId?: Types.ObjectId | string | null
    nota?: number | null
    recompra?: string | null
    proximaCompraEm?: Date | null
}

const asStatus = (value: unknown): RepurchaseStatus => (REPURCHASE_STATUSES.includes(value as RepurchaseStatus) ? (value as RepurchaseStatus) : "sem_ciclo")

/** Selo a partir do que a classificação gravou; cliente nunca classificado (ou classe excluída) = "Sem classe". */
export function badgeOf(stored: StoredClientClassificador | null | undefined, classes: readonly ClassificadorClassDto[]): ClientClassificadorBadgeDto {
    const classe = stored?.classeId ? classes.find((item) => item.id === String(stored.classeId)) : undefined
    return {
        classe: classe ? { id: classe.id, nome: classe.nome, cor: classe.cor } : null,
        nota: classe ? (stored?.nota ?? null) : null,
        recompra: asStatus(stored?.recompra),
        proximaCompraEm: stored?.proximaCompraEm ? new Date(stored.proximaCompraEm).toISOString() : null,
    }
}

/** Filtro de classe (`sem_classe` inclui quem nunca foi classificado). Só classes que existem. */
export function classFilter(values: readonly string[], known: ReadonlySet<string>): Record<string, unknown> | null {
    if (!values.length) return null
    const ids = values.filter((value) => value !== NO_CLASS && known.has(value)).map((value) => new Types.ObjectId(value))
    const noClass = values.includes(NO_CLASS)
    if (!ids.length && !noClass) return { _id: { $exists: false } }
    const or: Record<string, unknown>[] = []
    if (ids.length) or.push({ "classificador.classeId": { $in: ids } })
    if (noClass) or.push({ classificador: null }, { "classificador.classeId": null })
    return { $or: or }
}

/** Filtro de recompra (`sem_ciclo` inclui quem nunca foi classificado). */
export function repurchaseFilter(values: readonly string[]): Record<string, unknown> | null {
    if (!values.length) return null
    const or: Record<string, unknown>[] = [{ "classificador.recompra": { $in: [...values] } }]
    if (values.includes("sem_ciclo")) or.push({ classificador: null })
    return { $or: or }
}
