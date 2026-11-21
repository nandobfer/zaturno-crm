import type { OutboundInstruction } from "../outbound"

/**
 * `OutboundInstruction` → corpo de `POST /{phone_number_id}/messages` (WhatsApp Cloud API), cópia
 * do `MetaOutboundPayloadBuilder` do orquestrador antigo, restrito aos tipos que o CRM envia.
 * Formatos da documentação oficial da Meta (Graph v23+). Função pura.
 *
 * Mídia: `link` (https) ou `{ id }` quando o arquivo foi enviado antes à Meta (`mediaIds`, indexado
 * pelo link original — ver `outbound-media.ts`). O `summary` vai para o log sem URL assinada.
 */

type Json = string | number | boolean | null | Json[] | { [key: string]: Json }
type JsonObject = { [key: string]: Json }

export interface MetaOutboundPayload {
    body: JsonObject
    messageType: string
    summary: Record<string, string | number | boolean>
}

const META_BUTTON_TITLE_LIMIT = 20
const META_LIST_ROW_TITLE_LIMIT = 24
const META_LIST_BUTTON_LABEL_LIMIT = 20
const META_ELLIPSIS = "..."

export function truncateForMetaLimit(value: string, limit: number): string {
    if (value.length <= limit) return value
    if (limit <= META_ELLIPSIS.length) return value.slice(0, limit)
    return `${value.slice(0, limit - META_ELLIPSIS.length)}${META_ELLIPSIS}`
}

function defined(values: Record<string, Json | undefined>): JsonObject {
    const result: JsonObject = {}
    for (const [key, value] of Object.entries(values)) if (value !== undefined) result[key] = value
    return result
}

const describeLink = (link: string, mediaId: string | undefined) => (mediaId === undefined ? (link.split("?")[0] ?? "") : `id:${mediaId}`)

/** Parâmetros posicionais (`{{1}}`, `{{2}}`…) em ordem numérica; chaves não numéricas no fim, na ordem dada. */
export function orderedParameters(values: Record<string, string>): Array<[string, string]> {
    const entries = Object.entries(values)
    const numeric = (key: string) => (/^\d+$/.test(key) ? Number(key) : Number.POSITIVE_INFINITY)
    return entries.map((entry, index) => ({ entry, index })).sort((a, b) => numeric(a.entry[0]) - numeric(b.entry[0]) || a.index - b.index).map(({ entry }) => entry)
}

type Built = { messageType: string; content: Json; summary: Record<string, string | number | boolean> }
type InteractiveHeader = { type: "text"; text: string } | { type: "image" | "video"; link: string } | { type: "document"; link: string; fileName?: string }
type Of<T extends OutboundInstruction["type"]> = Extract<OutboundInstruction, { type: T }>

export function buildMetaPayload(to: string, instruction: OutboundInstruction, mediaIds: Record<string, string> = {}): MetaOutboundPayload {
    const media = (link: string): JsonObject => (mediaIds[link] === undefined ? { link } : { id: mediaIds[link] })
    const linked = (item: { type: string; link: string; fileName?: string }): JsonObject => ({
        ...media(item.link),
        ...(item.type === "document" && item.fileName !== undefined ? { filename: item.fileName } : {}),
    })
    const header = (value: InteractiveHeader): JsonObject => (value.type === "text" ? { type: "text", text: value.text } : { type: value.type, [value.type]: linked(value) })
    const interactive = (
        interactiveType: string,
        parts: { header?: InteractiveHeader; body?: string; footer?: string; action: JsonObject },
        summary: Record<string, string | number | boolean> = {},
    ): Built => ({
        messageType: "interactive",
        content: defined({
            type: interactiveType,
            header: parts.header === undefined ? undefined : header(parts.header),
            body: parts.body === undefined ? undefined : { text: parts.body },
            footer: parts.footer === undefined ? undefined : { text: parts.footer },
            action: parts.action,
        }),
        summary: { interactiveType, ...summary },
    })

    const buildMedia = (value: Of<"media">): Built => {
        const type = value.mediaType === "other" ? "document" : value.mediaType
        const object = media(value.referenceUrl)
        const summary = { media: describeLink(value.referenceUrl, mediaIds[value.referenceUrl]) }
        if (type === "audio" || type === "sticker") return { messageType: type, content: object, summary }
        if (type === "document") return { messageType: type, content: { ...object, ...defined({ caption: value.caption, filename: value.fileName }) }, summary }
        return { messageType: type, content: { ...object, ...defined({ caption: value.caption }) }, summary }
    }

    /** 1–3 botões de resposta; 4–10 lista de uma seção; 11+ texto numerado (limites da Meta). */
    const buildButtons = (value: Of<"interactive_buttons">): Built => {
        const count = value.buttons.length
        if (count > 10) {
            const lines = value.buttons.map((button, index) => `${index + 1}. ${button.title}`).join("\n")
            return { messageType: "text", content: { body: `${value.body}\n\n${lines}` }, summary: { itemCount: count, fallback: "text" } }
        }
        if (count > 3) {
            return interactive(
                "list",
                {
                    header: value.header?.type === "text" ? value.header : undefined,
                    body: value.body,
                    footer: value.footer,
                    action: {
                        button: truncateForMetaLimit(value.listButtonLabel ?? "Ver opções", META_LIST_BUTTON_LABEL_LIMIT),
                        sections: [{ rows: value.buttons.map((button) => ({ id: button.id, title: truncateForMetaLimit(button.title, META_LIST_ROW_TITLE_LIMIT) })) }],
                    },
                },
                { itemCount: count },
            )
        }
        return interactive(
            "button",
            {
                header: value.header,
                body: value.body,
                footer: value.footer,
                action: { buttons: value.buttons.map((button) => ({ type: "reply", reply: { id: button.id, title: truncateForMetaLimit(button.title, META_BUTTON_TITLE_LIMIT) } })) },
            },
            { itemCount: count },
        )
    }

    const templateComponents = (value: Of<"template">): Json[] => {
        const text = (values: Record<string, string>): JsonObject[] => orderedParameters(values).map(([, item]) => ({ type: "text", text: item }))
        const headerParameters: JsonObject[] = value.headerMedia
            ? [{ type: value.headerMedia.type, [value.headerMedia.type]: linked(value.headerMedia) }]
            : text(value.headerParameters ?? {})
        const bodyParameters = text(value.parameters)
        const buttons = (value.buttonParameters ?? []).map((button): JsonObject => {
            const parameter: JsonObject =
                button.subType === "url"
                    ? { type: "text", text: button.value }
                    : button.subType === "copy_code"
                      ? { type: "coupon_code", coupon_code: button.value }
                      : { type: "payload", payload: button.value }
            return { type: "button", sub_type: button.subType, index: String(button.index), parameters: [parameter] }
        })
        return [
            ...(headerParameters.length > 0 ? [{ type: "header", parameters: headerParameters }] : []),
            ...(bodyParameters.length > 0 ? [{ type: "body", parameters: bodyParameters }] : []),
            ...buttons,
        ]
    }

    const build = (): Built => {
        switch (instruction.type) {
            case "text":
                return { messageType: "text", content: defined({ body: instruction.text, preview_url: instruction.previewUrl }), summary: { preview: instruction.text.slice(0, 120) } }
            case "template": {
                const components = templateComponents(instruction)
                return {
                    messageType: "template",
                    content: { name: instruction.templateName, language: { code: instruction.language ?? "pt_BR" }, ...(components.length > 0 ? { components } : {}) },
                    summary: { templateName: instruction.templateName, language: instruction.language ?? "pt_BR" },
                }
            }
            case "media":
                return buildMedia(instruction)
            case "interactive_buttons":
                return buildButtons(instruction)
            case "interactive_list":
                return interactive(
                    "list",
                    {
                        header: instruction.header,
                        body: instruction.body,
                        footer: instruction.footer,
                        action: {
                            button: instruction.buttonText,
                            sections: instruction.sections.map((section) =>
                                defined({ title: section.title, rows: section.rows.map((row) => defined({ id: row.id, title: row.title, description: row.description })) }),
                            ),
                        },
                    },
                    { itemCount: instruction.sections.reduce((total, section) => total + section.rows.length, 0) },
                )
            case "interactive_cta_url":
                return interactive("cta_url", {
                    header: instruction.header,
                    body: instruction.body,
                    footer: instruction.footer,
                    action: { name: "cta_url", parameters: { display_text: instruction.buttonText, url: instruction.url } },
                })
            case "location_request":
                return interactive("location_request_message", { body: instruction.body, action: { name: "send_location" } })
            case "location":
                return {
                    messageType: "location",
                    content: defined({ latitude: instruction.latitude, longitude: instruction.longitude, name: instruction.name, address: instruction.address }),
                    summary: {},
                }
            case "contacts":
                return {
                    messageType: "contacts",
                    content: instruction.contacts.map((contact) =>
                        defined({
                            name: defined({ formatted_name: contact.name.formattedName, first_name: contact.name.firstName, last_name: contact.name.lastName }),
                            phones: contact.phones?.map((phone) => defined({ phone: phone.phone, type: phone.type, wa_id: phone.waId })),
                            emails: contact.emails?.map((email) => defined({ email: email.email, type: email.type })),
                            addresses: contact.addresses?.map((address) =>
                                defined({
                                    street: address.street,
                                    city: address.city,
                                    state: address.state,
                                    zip: address.zip,
                                    country: address.country,
                                    country_code: address.countryCode,
                                    type: address.type,
                                }),
                            ),
                            org: contact.organization === undefined ? undefined : defined({ ...contact.organization }),
                            urls: contact.urls?.map((url) => defined({ url: url.url, type: url.type })),
                        }),
                    ),
                    summary: { itemCount: instruction.contacts.length },
                }
            case "reaction":
                return { messageType: "reaction", content: { message_id: instruction.targetMessageId, emoji: instruction.emoji }, summary: { targetMessageId: instruction.targetMessageId } }
        }
    }

    const built = build()
    const replyTo = instruction.type === "reaction" ? undefined : instruction.replyToMessageId
    const body: JsonObject = {
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to,
        type: built.messageType,
        ...(replyTo ? { context: { message_id: replyTo } } : {}),
        [built.messageType]: built.content,
    }
    return { body, messageType: built.messageType, summary: { instructionType: instruction.type, ...built.summary } }
}

/** Links de mídia de uma instrução (corpo, cabeçalho de interativo ou de template). */
export function mediaLinksOf(instruction: OutboundInstruction): Array<{ link: string; kind: "image" | "video" | "audio" | "document" | "sticker" }> {
    switch (instruction.type) {
        case "media":
            return [{ link: instruction.referenceUrl, kind: instruction.mediaType === "other" ? "document" : instruction.mediaType }]
        case "template":
            return instruction.headerMedia ? [{ link: instruction.headerMedia.link, kind: instruction.headerMedia.type }] : []
        case "interactive_buttons":
        case "interactive_cta_url":
            return instruction.header && instruction.header.type !== "text" ? [{ link: instruction.header.link, kind: instruction.header.type }] : []
        default:
            return []
    }
}
