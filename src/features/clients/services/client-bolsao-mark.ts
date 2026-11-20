import { Types } from "mongoose"
import type { ClientBolsaoMark } from "../utils/client-bolsao"

type StoredMark = { desde: Date; motivo: string; deUserId?: Types.ObjectId | null; dias?: number | null } | null | undefined

/** Marca gravada no cliente → forma das funções puras (`bolsaoTransition`). */
export function readBolsaoMark(stored: StoredMark): ClientBolsaoMark | null {
    if (!stored) return null
    return { desde: stored.desde, motivo: stored.motivo as ClientBolsaoMark["motivo"], deUserId: stored.deUserId ? String(stored.deUserId) : null, dias: stored.dias ?? null }
}

/** `$set` do Bolsão para a gravação (vazio quando a marca não muda). */
export function bolsaoSet(mark: ClientBolsaoMark | null | undefined): { bolsao?: { desde: Date; motivo: string; deUserId: Types.ObjectId | null; dias: number | null } | null } {
    if (mark === undefined) return {}
    return { bolsao: mark ? { desde: mark.desde, motivo: mark.motivo, deUserId: mark.deUserId ? new Types.ObjectId(mark.deUserId) : null, dias: mark.dias ?? null } : null }
}
