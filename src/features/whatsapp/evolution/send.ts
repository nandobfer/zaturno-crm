import type { IWhatsAppWebInstance } from "@/lib/db/models/WhatsAppWebInstance"
import { Message } from "@/lib/db/models/Message"
import type { OutboundInstruction } from "../outbound"
import { numberToJid } from "./constants"
import { evolution, EvolutionError } from "./server/client"

/**
 * Adaptador de envio do WhatsApp Web (ZC-47), ao lado do adaptador da Meta, por trás de `sendOutbound`. Converte a
 * instrução do CRM na chamada da Evolution:
 * - texto → `sendText` (com citação); mídia → `sendMedia`, `sendWhatsAppAudio` ou `sendSticker` (arquivo em base64,
 *   lido do storage: o S3 local/privado não é alcançável pelo servidor da Evolution);
 * - reação, localização e contatos → as rotas próprias;
 * - interativos (botões, lista, link, pedido de localização) → texto numerado, como a Meta faz com 11+ botões;
 * - template → recusado (`TEMPLATE_NOT_SUPPORTED`): no WhatsApp Web nenhum fluxo usa template.
 * Nunca lança: devolve o resultado classificado.
 */

export type EvolutionSendResult =
    | { status: "sent"; providerMessageId: string | null }
    | { status: "failed"; errorCode: string; errorMessage: string; retryable: boolean }

const MAX_MEDIA_BYTES = 64 * 1024 * 1024

async function mediaBase64(url: string): Promise<string> {
    const response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(60_000) })
    if (!response.ok) throw new Error(`HTTP ${response.status} ao ler o arquivo do envio`)
    const buffer = Buffer.from(await response.arrayBuffer())
    if (buffer.byteLength > MAX_MEDIA_BYTES) throw new Error("Arquivo grande demais para o WhatsApp Web")
    return buffer.toString("base64")
}

/** Botões/lista como texto numerado (o WhatsApp Web não mostra botões de forma confiável). */
export function numberedText(body: string, options: string[], footer?: string): string {
    const lines = options.map((title, index) => `${index + 1}. ${title}`).join("\n")
    return [body, lines, footer].filter((part) => part && part.trim()).join("\n\n")
}

function headerText(header: { type: string; text?: string } | undefined): string {
    return header?.type === "text" && header.text ? `*${header.text}*` : ""
}

/** Texto equivalente de um interativo (ou `null` quando a instrução não é interativa). */
export function interactiveAsText(instruction: OutboundInstruction): string | null {
    switch (instruction.type) {
        case "interactive_buttons":
            return [headerText(instruction.header), numberedText(instruction.body, instruction.buttons.map((button) => button.title), instruction.footer)].filter(Boolean).join("\n\n")
        case "interactive_list":
            return [headerText(instruction.header), numberedText(instruction.body, instruction.sections.flatMap((section) => section.rows.map((row) => (row.description ? `${row.title} — ${row.description}` : row.title))), instruction.footer)]
                .filter(Boolean)
                .join("\n\n")
        case "interactive_cta_url":
            return [headerText(instruction.header), instruction.body, `${instruction.buttonText}: ${instruction.url}`, instruction.footer].filter((part) => part && part.trim()).join("\n\n")
        case "location_request":
            return instruction.body
        default:
            return null
    }
}

function classify(error: unknown): EvolutionSendResult {
    if (error instanceof EvolutionError) {
        const retryable = error.code === "UNREACHABLE" || error.code === "UPSTREAM" || error.code === "NOT_CONFIGURED"
        if (error.code === "TIMEOUT") return { status: "failed", errorCode: "SEND_OUTCOME_UNKNOWN", errorMessage: "O WhatsApp Web não confirmou o envio a tempo. Confira a conversa antes de reenviar.", retryable: false }
        if (error.code === "BAD_REQUEST") return { status: "failed", errorCode: "WHATSAPP_WEB_REJECTED", errorMessage: "O WhatsApp Web recusou esta mensagem (confira se o número tem WhatsApp).", retryable: false }
        return { status: "failed", errorCode: "WHATSAPP_WEB_UNAVAILABLE", errorMessage: "O WhatsApp Web não está disponível no momento.", retryable }
    }
    return { status: "failed", errorCode: "WHATSAPP_WEB_SEND_FAILED", errorMessage: error instanceof Error ? error.message : "Falha no envio pelo WhatsApp Web", retryable: true }
}

export async function sendViaEvolution(instance: Pick<IWhatsAppWebInstance, "evolutionName" | "companyId">, to: string, instruction: OutboundInstruction): Promise<EvolutionSendResult> {
    const name = instance.evolutionName
    const number = to.replace(/\D/g, "")
    const quotedId = "replyToMessageId" in instruction ? (instruction.replyToMessageId ?? null) : null
    try {
        let sent: { key: { id: string } }
        switch (instruction.type) {
            case "text":
                sent = await evolution.sendText(name, { number, text: instruction.text, linkPreview: instruction.previewUrl, quotedId })
                break
            case "media": {
                const media = await mediaBase64(instruction.referenceUrl)
                if (instruction.mediaType === "audio") sent = await evolution.sendWhatsAppAudio(name, { number, audio: media, quotedId })
                else if (instruction.mediaType === "sticker") sent = await evolution.sendSticker(name, { number, sticker: media, quotedId })
                else
                    sent = await evolution.sendMedia(name, {
                        number,
                        mediatype: instruction.mediaType === "image" || instruction.mediaType === "video" ? instruction.mediaType : "document",
                        mimetype: instruction.mimeType,
                        media,
                        caption: instruction.caption,
                        fileName: instruction.fileName,
                        quotedId,
                    })
                break
            }
            case "reaction": {
                // A Evolution precisa saber se a mensagem reagida foi nossa (`fromMe`).
                const target = await Message.findOne({ companyId: instance.companyId, canalMessageId: instruction.targetMessageId }).select({ direcao: 1 }).lean<{ direcao?: string }>()
                sent = await evolution.sendReaction(name, { key: { remoteJid: numberToJid(number), fromMe: target?.direcao === "saida", id: instruction.targetMessageId }, reaction: instruction.emoji })
                break
            }
            case "location":
                sent = await evolution.sendLocation(name, { number, latitude: instruction.latitude, longitude: instruction.longitude, name: instruction.name, address: instruction.address, quotedId })
                break
            case "contacts":
                sent = await evolution.sendContact(name, {
                    number,
                    quotedId,
                    contact: instruction.contacts.map((contact) => {
                        const phone = contact.phones?.[0]
                        return {
                            fullName: contact.name.formattedName,
                            phoneNumber: phone?.phone ?? "",
                            ...(phone?.waId ? { wuid: phone.waId } : {}),
                            ...(contact.organization?.company ? { organization: contact.organization.company } : {}),
                            ...(contact.emails?.[0]?.email ? { email: contact.emails[0].email } : {}),
                            ...(contact.urls?.[0]?.url ? { url: contact.urls[0].url } : {}),
                        }
                    }),
                })
                break
            case "template":
                return { status: "failed", errorCode: "TEMPLATE_NOT_SUPPORTED", errorMessage: "Templates não são enviados pelo WhatsApp Web.", retryable: false }
            default: {
                const text = interactiveAsText(instruction) ?? ""
                sent = await evolution.sendText(name, { number, text, quotedId })
            }
        }
        return { status: "sent", providerMessageId: sent.key.id ?? null }
    } catch (error) {
        return classify(error)
    }
}
