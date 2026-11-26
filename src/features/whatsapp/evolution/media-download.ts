import { createHash } from "crypto"
import type { IWhatsAppWebInstance } from "@/lib/db/models/WhatsAppWebInstance"
import type { InboundMediaDownload } from "../meta/media-download"
import { evolution, EvolutionError } from "./server/client"

/**
 * Arquivo de uma mensagem recebida pelo WhatsApp Web (ZC-47): `getBase64FromMediaMessage` da Evolution, pelo id da
 * mensagem (`referenceHandle`). Mesmo contrato do download da Meta; nunca lança.
 */
export async function downloadWebMedia(instance: Pick<IWhatsAppWebInstance, "evolutionName">, messageId: string): Promise<InboundMediaDownload> {
    try {
        const file = await evolution.mediaBase64(instance.evolutionName, messageId)
        const data = Buffer.from(file.base64.replace(/^data:[^;]+;base64,/, ""), "base64")
        return { ok: true, data, mimeType: file.mimetype ?? "application/octet-stream", sha256: createHash("sha256").update(data).digest("base64"), fileSize: data.byteLength }
    } catch (error) {
        const gone = error instanceof EvolutionError && (error.code === "NOT_FOUND" || error.code === "BAD_REQUEST")
        return { ok: false, gone, reason: error instanceof Error ? error.message : "Falha ao baixar a mídia" }
    }
}
