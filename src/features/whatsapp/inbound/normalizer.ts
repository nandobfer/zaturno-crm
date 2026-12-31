import type { IMessage, MessageContent } from "@/lib/db/models/Message"
import type { MetaMediaFile, MetaWebhookMessage } from "../meta/webhook-parser"
import type { InboundReferral } from "@/features/marketing/utils/origin"
import { separateReference } from "./site-reference"

/**
 * Mensagem recebida da Meta → mensagem do CRM (cópia do `normalizeMessage` do orquestrador antigo +
 * `contentFrom` do CRM antigo). Arquivos nascem `midia.status: "pendente"` com o id da Meta em
 * `referenceHandle`; reações não viram balão (aplicadas à mensagem-alvo). Função pura.
 */

export interface NormalizedInbound {
    channelMessageId: string
    receivedAt: Date
    tipo: IMessage["tipo"]
    conteudo: MessageContent
    /** Resposta de botão/lista (id do botão) — avança fluxos e registra o evento `botao`. */
    buttonPayload: string | null
    /** Texto avaliado pelo detector de descadastro/consentimento. */
    optOutText: string | null
    reaction: { emoji: string; targetMessageId: string } | null
    /** Chegada no CRM (ZC-90, entrada do webhook; gravada em `Message.recebidaEm`). Ausente = a entrada no `deliverInbound`. */
    arrivedAt?: Date
    /**
     * Metadados do clique (ZC-93), fora de `conteudo`: só o recebimento ao vivo os lê, para decidir se a empresa pode
     * guardá-los. O histórico importado e o eco do celular gravam apenas `conteudo`.
     */
    referral?: InboundReferral | null
    /** Referências do site tiradas do texto (ZC-97). Só o recebimento ao vivo as usa; nunca são gravadas em claro. */
    referencias?: string[]
}

const nonEmpty = (value: string | undefined | null) => (value ? value : undefined)

function envelope(message: MetaWebhookMessage): MessageContent {
    const base: MessageContent = {}
    if (message.context?.id) base.citacao = { canalMessageId: message.context.id }
    if (message.context?.forwarded || message.context?.frequently_forwarded) base.encaminhada = true
    const referral = message.referral
    // Só o tipo e o título ficam na conversa (ZC-93): o id do clique, os links e a descrição não entram na mensagem.
    if (referral && (referral.headline || referral.source_type)) {
        base.origemAnuncio = {
            ...(referral.headline ? { headline: referral.headline } : {}),
            ...(referral.source_type ? { sourceType: referral.source_type } : {}),
        }
    }
    return base
}

function referralOf(message: MetaWebhookMessage): InboundReferral | null {
    const { referral } = message
    if (!referral || Object.keys(referral).length === 0) return null
    return { sourceType: referral.source_type || null, titulo: referral.headline || null, sourceId: referral.source_id || null, ctwaClid: referral.ctwa_clid || null }
}

function media(mediaType: "image" | "audio" | "video" | "document", file: MetaMediaFile | undefined, extra: Partial<NonNullable<MessageContent["midia"]>> = {}): NonNullable<MessageContent["midia"]> {
    const mimeType = file?.mime_type ?? "application/octet-stream"
    return {
        mediaType,
        mimeType,
        ...(file?.filename ? { fileName: file.filename } : {}),
        ...(file?.sha256 ? { sha256: file.sha256 } : {}),
        ...(file?.caption ? { caption: file.caption } : {}),
        ...(file?.id ? { referenceHandle: file.id } : {}),
        status: "pendente",
        ...(mediaType === "audio" && /ogg|opus/.test(mimeType) ? { voz: true } : {}),
        ...extra,
    }
}

export const normalizeInbound = (message: MetaWebhookMessage): NormalizedInbound => separateReference(normalizeMessage(message))

function normalizeMessage(message: MetaWebhookMessage): NormalizedInbound {
    const seconds = Number(message.timestamp)
    const receivedAt = Number.isFinite(seconds) && seconds > 0 ? new Date(seconds * 1000) : new Date()
    const base = envelope(message)
    const result = (tipo: IMessage["tipo"], conteudo: MessageContent, extra: Partial<NormalizedInbound> = {}): NormalizedInbound => ({
        channelMessageId: message.id!,
        receivedAt,
        tipo,
        conteudo: { ...base, ...conteudo },
        buttonPayload: null,
        optOutText: null,
        reaction: null,
        referral: referralOf(message),
        ...extra,
    })

    switch (message.type) {
        case "text": {
            const texto = message.text?.body ?? ""
            return result("text", { texto }, { optOutText: texto })
        }
        case "button": {
            // Botão de resposta rápida de template.
            const payload = message.button?.payload ?? message.button?.text ?? ""
            return result("button_reply", { texto: message.button?.text, botaoId: payload }, { buttonPayload: payload, optOutText: message.button?.text ?? null })
        }
        case "interactive": {
            const interactive = message.interactive
            if (interactive?.type === "button_reply" || interactive?.type === "list_reply") {
                const reply = interactive.type === "list_reply" ? interactive.list_reply : interactive.button_reply
                return result("button_reply", { texto: reply?.title, botaoId: reply?.id ?? "" }, { buttonPayload: reply?.id ?? "", optOutText: reply?.title ?? null })
            }
            if (interactive?.type === "nfm_reply") {
                return result("flow_reply", { texto: interactive.nfm_reply?.body, flow: { responseJson: interactive.nfm_reply?.response_json ?? "{}", flowName: nonEmpty(interactive.nfm_reply?.name) } })
            }
            return result("unsupported", { tipoOriginal: `interactive.${interactive?.type ?? "unknown"}` })
        }
        case "image":
        case "video":
        case "document":
            return result("media", { texto: message[message.type]?.caption, midia: media(message.type, message[message.type]) })
        case "audio":
            return result("media", { midia: media("audio", message.audio, message.audio?.voice ? { voz: true } : {}) })
        case "sticker":
            return result("sticker", { midia: media("image", { ...message.sticker, mime_type: message.sticker?.mime_type ?? "image/webp" }, { animated: Boolean(message.sticker?.animated) }) })
        case "location": {
            const location = message.location
            if (typeof location?.latitude !== "number" || typeof location.longitude !== "number") return result("unsupported", { tipoOriginal: "location" })
            return result("location", { localizacao: { latitude: location.latitude, longitude: location.longitude, name: nonEmpty(location.name), address: nonEmpty(location.address), url: nonEmpty(location.url) } })
        }
        case "contacts":
            return result("contacts", {
                contatos: (message.contacts ?? []).map((card) => ({
                    nome: card.name?.formatted_name || [card.name?.first_name, card.name?.last_name].filter(Boolean).join(" ") || "Contato",
                    telefones: (card.phones ?? []).map((phone) => ({ phone: phone.phone, waId: phone.wa_id, type: phone.type })),
                    ...(card.emails?.length ? { emails: card.emails.filter((item) => item.email).map((item) => ({ email: item.email!, ...(item.type ? { type: item.type } : {}) })) } : {}),
                    ...(card.org?.company ? { empresa: card.org.company } : {}),
                    ...(card.org?.title ? { cargo: card.org.title } : {}),
                })),
            })
        case "reaction":
            return result("unsupported", {}, { reaction: { emoji: message.reaction?.emoji ?? "", targetMessageId: message.reaction?.message_id ?? "" } })
        case "order": {
            const items = (message.order?.product_items ?? []).map((item) => ({
                productRetailerId: item.product_retailer_id ?? "",
                quantity: Number(item.quantity ?? 0),
                itemPrice: Number(item.item_price ?? 0),
                currency: item.currency ?? "",
            }))
            return result("order", { texto: nonEmpty(message.order?.text), pedido: { catalogId: nonEmpty(message.order?.catalog_id), itens: items } })
        }
        default:
            return result("unsupported", { tipoOriginal: message.type ?? "unknown" })
    }
}
