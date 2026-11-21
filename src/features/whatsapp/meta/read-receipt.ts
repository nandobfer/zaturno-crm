import { graphRequest } from "./graph-client"
import type { NumberCredentials } from "../numbers/credentials"

/**
 * Confirmação de leitura (e "digitando") pela Cloud API: `POST /{phone_number_id}/messages` com
 * `status: "read"` e, opcionalmente, `typing_indicator: { type: "text" }` (some ao responder ou em
 * 25 s). Sai pelo número que recebeu. Nunca lança; falha só vai para o debug.
 */
export async function markMessageRead(number: Pick<NumberCredentials, "phoneNumberId" | "accessToken">, channelMessageId: string, typing = false): Promise<boolean> {
    const result = await graphRequest(`${number.phoneNumberId}/messages`, {
        method: "POST",
        token: number.accessToken,
        json: { messaging_product: "whatsapp", status: "read", message_id: channelMessageId, ...(typing ? { typing_indicator: { type: "text" } } : {}) },
        label: typing ? "Confirmar leitura + digitando" : "Confirmar leitura",
    })
    return result.ok
}
