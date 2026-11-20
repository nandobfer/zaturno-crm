import type { Types } from "mongoose"
import { publishCompanyEvent, userChannel } from "@/lib/pusher/channels"
import { VISITS_EVENT } from "../constants"

type Id = Types.ObjectId | string

/**
 * `visits-changed` (issue #51): canais da empresa e da filial do cliente e o canal pessoal de quem visita.
 * Payload mínimo (ids). Só depois de gravar e auditar.
 */
export async function publishVisitChanged(companyId: string, visit: { _id: Id; clientId: Id; filialId?: Id | null; vendedorId: Id }, extraUsers: string[] = []): Promise<void> {
    const users = [...new Set([String(visit.vendedorId), ...extraUsers])]
    await publishCompanyEvent({
        companyId,
        filialId: visit.filialId ? String(visit.filialId) : null,
        event: VISITS_EVENT,
        payload: { visitId: String(visit._id), clientId: String(visit.clientId) },
        extraChannels: users.map(userChannel),
    })
}
