import { graphRequest } from "./graph-client"
import { mediaLinksOf } from "./payload-builder"
import type { OutboundInstruction } from "../outbound"
import type { MetaErrorInput } from "./failure-classifier"

/**
 * Mídia de saída (D-32 do orquestrador antigo): link `https` vai direto para a Meta (`link`); link
 * `http` (ex.: MinIO local) a Meta não baixa — o CRM baixa, valida o tamanho e envia por
 * `POST /{phone_number_id}/media`, usando o `{ id }` devolvido. URLs nunca vão para o log.
 */

export const OUTBOUND_MEDIA_MAX_BYTES = 100 * 1024 * 1024

export type PreparedMedia = { ok: true; mediaIds: Record<string, string> } | { ok: false; error: MetaErrorInput & { message: string } }

export async function prepareOutboundMedia(instruction: OutboundInstruction, credentials: { phoneNumberId: string; accessToken: string }): Promise<PreparedMedia> {
    const mediaIds: Record<string, string> = {}
    for (const { link } of mediaLinksOf(instruction)) {
        if (!/^http:\/\//i.test(link) || mediaIds[link]) continue
        let response: Response
        try {
            response = await fetch(link, { cache: "no-store", signal: AbortSignal.timeout(60_000) })
        } catch {
            return { ok: false, error: { httpStatus: 0, network: true, message: "Não foi possível baixar o arquivo para enviar pelo WhatsApp" } }
        }
        if (!response.ok) return { ok: false, error: { httpStatus: response.status, message: `Arquivo indisponível para envio (HTTP ${response.status})` } }
        const data = await response.arrayBuffer()
        if (data.byteLength > OUTBOUND_MEDIA_MAX_BYTES) return { ok: false, error: { message: "Arquivo maior que o limite de 100 MB da Meta" } }
        const mimeType = (response.headers.get("content-type") ?? "application/octet-stream").split(";")[0]!.trim()
        const form = new FormData()
        form.append("messaging_product", "whatsapp")
        form.append("type", mimeType)
        form.append("file", new Blob([data], { type: mimeType }), "arquivo")
        const uploaded = await graphRequest<{ id?: string }>(`${credentials.phoneNumberId}/media`, { token: credentials.accessToken, form, label: "Enviar mídia", timeoutMs: 60_000 })
        if (!uploaded.ok) return { ok: false, error: uploaded.error }
        if (!uploaded.data.id) return { ok: false, error: { message: "A Meta não devolveu o id da mídia enviada" } }
        mediaIds[link] = uploaded.data.id
    }
    return { ok: true, mediaIds }
}
