import type { Types } from "mongoose"
import { publishCompanyEvent } from "@/lib/pusher/channels"
import { CLIENT_BOLSAO_EVENT } from "../utils/client-bolsao"

/**
 * O cliente entrou (`noBolsao: true`) ou saiu do Bolsão: some ou aparece na hora nas listas do
 * Bolsão e em Clientes. Canal da filial do cliente (e `-all`); payload mínimo. Depois de gravar e auditar.
 */
export async function publishClientBolsaoChanged(companyId: string, client: { _id: Types.ObjectId | string; filialId: Types.ObjectId | string | null }, noBolsao: boolean): Promise<boolean> {
    return publishCompanyEvent({
        companyId: String(companyId),
        filialId: client.filialId ? String(client.filialId) : null,
        event: CLIENT_BOLSAO_EVENT,
        payload: { clientId: String(client._id), noBolsao },
    })
}
