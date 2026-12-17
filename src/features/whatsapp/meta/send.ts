import { graphRequest } from "./graph-client"
import { buildMetaPayload } from "./payload-builder"
import { prepareOutboundMedia } from "./outbound-media"
import { classifyMetaFailure, failureMessage, type MetaFailure } from "./failure-classifier"
import type { NumberCredentials } from "../numbers/credentials"
import type { OutboundInstruction } from "../outbound"

/**
 * Adapter Meta do canal WhatsApp: `POST /{phone_number_id}/messages` com o token do número da
 * empresa. Nunca lança. Erro da Meta vira `{ errorCode, errorMessage, retryable, failure }`.
 */

export type MetaSendResult =
    /** `dispatchedAt` (ZC-90): saída do `POST /messages`, depois da preparação da mídia e da resolução da URL. */
    | { status: "sent"; providerMessageId: string | null; messageType: string; dispatchedAt: Date | null }
    | { status: "failed"; errorCode: string; errorMessage: string; retryable: boolean; failure: MetaFailure }

interface MessagesResponse {
    messages?: Array<{ id?: string; message_status?: string }>
}

export async function sendViaMeta(credentials: NumberCredentials, to: string, instruction: OutboundInstruction): Promise<MetaSendResult> {
    const fail = (failure: MetaFailure): MetaSendResult => ({ status: "failed", errorCode: failure.code, errorMessage: failureMessage(failure), retryable: failure.retryable, failure })
    const media = await prepareOutboundMedia(instruction, credentials)
    if (!media.ok) return fail(classifyMetaFailure(media.error))
    const payload = buildMetaPayload(to, instruction, media.mediaIds)
    let dispatchedAt: Date | null = null
    const response = await graphRequest<MessagesResponse>(`${credentials.phoneNumberId}/messages`, {
        method: "POST",
        token: credentials.accessToken,
        json: payload.body,
        label: `Enviar ${payload.messageType}`,
        onDispatch: (at) => {
            dispatchedAt = at
        },
    })
    if (!response.ok) {
        // A Meta pode ter aceitado (tempo limite, conexão cortada no meio): resultado incerto e
        // definitivo para esta chave — reenviar com a mesma chave poderia duplicar a mensagem.
        if (response.error.ambiguous) {
            return fail({ code: "SEND_OUTCOME_UNKNOWN", reason: "A Meta não confirmou o envio a tempo: a mensagem pode ter sido entregue. Confira antes de reenviar.", retryable: false })
        }
        return fail(classifyMetaFailure(response.error))
    }
    return { status: "sent", providerMessageId: response.data.messages?.[0]?.id ?? null, messageType: payload.messageType, dispatchedAt }
}
