import { graphDownload, graphRequest } from "./graph-client"
import type { NumberCredentials } from "../numbers/credentials"

/**
 * Mídia recebida (fase 4 do orquestrador antigo): `GET /{media-id}` devolve a URL temporária, o tipo,
 * o tamanho e o sha256; o arquivo é baixado com o Bearer do número que recebeu. A Meta guarda a
 * mídia por 30 dias: id desconhecido/expirado = `gone`. Nunca lança.
 */

export const INBOUND_MEDIA_MAX_BYTES = 100 * 1024 * 1024

export type InboundMediaDownload =
    | { ok: true; data: Buffer; mimeType: string; sha256: string | null; fileSize: number }
    | { ok: false; gone: boolean; reason: string }

export async function downloadMetaMedia(number: Pick<NumberCredentials, "accessToken">, mediaId: string): Promise<InboundMediaDownload> {
    const info = await graphRequest<{ url?: string; mime_type?: string; sha256?: string; file_size?: number }>(mediaId, { token: number.accessToken, label: "Ler mídia recebida" })
    if (!info.ok) {
        const gone = info.error.httpStatus === 404 || info.error.code === 100 || info.error.code === 131052
        return { ok: false, gone, reason: info.error.details ?? info.error.message }
    }
    if (!info.data.url) return { ok: false, gone: false, reason: "A Meta não devolveu o endereço da mídia" }
    const file = await graphDownload(info.data.url, number.accessToken, INBOUND_MEDIA_MAX_BYTES)
    if (!file.ok) return { ok: false, gone: file.error.httpStatus === 404, reason: file.error.message }
    return {
        ok: true,
        data: file.data,
        mimeType: (info.data.mime_type ?? file.mimeType ?? "application/octet-stream").split(";")[0]!.trim(),
        sha256: info.data.sha256 ?? null,
        fileSize: file.data.byteLength,
    }
}
