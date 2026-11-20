/**
 * Ponto único de envio de mensagens pelo WhatsApp. O canal ainda não existe no produto (será
 * reconstruído numa entrega própria): `sendOutbound` não acessa a rede e sempre devolve
 * `failed` com o código `WHATSAPP_IN_DEVELOPMENT`. Nunca lança.
 */

export const WHATSAPP_IN_DEVELOPMENT = "WHATSAPP_IN_DEVELOPMENT"

type ReplyTo = { replyToMessageId?: string }

type MediaHeader =
    | { type: "text"; text: string }
    | { type: "image" | "video"; link: string }
    | { type: "document"; link: string; fileName?: string }

interface OutboundContact {
    name: { formattedName: string; firstName?: string; lastName?: string }
    phones?: Array<{ phone: string; type?: string; waId?: string }>
    emails?: Array<{ email: string; type?: string }>
    addresses?: Array<{ street?: string; city?: string; state?: string; zip?: string; country?: string; countryCode?: string; type?: string }>
    organization?: { company?: string; department?: string; title?: string }
    urls?: Array<{ url: string; type?: string }>
}

/** Instrução de envio (texto, template, mídia, interativos, localização, contatos e reação). */
export type OutboundInstruction =
    | ({ type: "text"; text: string; previewUrl?: boolean } & ReplyTo)
    | ({
          type: "template"
          templateName: string
          parameters: Record<string, string>
          headerParameters?: Record<string, string>
          language?: string
          headerMedia?: { type: "image" | "video" | "document"; link: string; fileName?: string }
          buttonParameters?: Array<{ index: number; subType: "url" | "copy_code" | "quick_reply"; value: string }>
      } & ReplyTo)
    | ({
          type: "media"
          mediaType: "image" | "audio" | "video" | "document" | "sticker" | "other"
          mimeType: string
          fileName?: string
          referenceUrl: string
          caption?: string
      } & ReplyTo)
    | ({
          type: "interactive_buttons"
          body: string
          buttons: Array<{ id: string; title: string }>
          listButtonLabel?: string
          header?: MediaHeader
          footer?: string
      } & ReplyTo)
    | ({
          type: "interactive_list"
          body: string
          buttonText: string
          sections: Array<{ title?: string; rows: Array<{ id: string; title: string; description?: string }> }>
          header?: { type: "text"; text: string }
          footer?: string
      } & ReplyTo)
    | ({ type: "interactive_cta_url"; body: string; buttonText: string; url: string; header?: MediaHeader; footer?: string } & ReplyTo)
    | ({ type: "location_request"; body: string } & ReplyTo)
    | ({ type: "location"; latitude: number; longitude: number; name?: string; address?: string } & ReplyTo)
    | ({ type: "contacts"; contacts: OutboundContact[] } & ReplyTo)
    | { type: "reaction"; targetMessageId: string; emoji: string }

export interface OutboundSendInput {
    /** Número normalizado do destinatário (apenas dígitos). */
    to: string
    payload: OutboundInstruction
    /** Chave única por tentativa (reenvio usa nova chave). */
    idempotencyKey: string
    /** Id da mensagem no CRM (correlação). */
    messageId: string
    correlationId?: string
    /** Empresa que envia. */
    companyId?: string
}

export type OutboundSendResult =
    | { status: "sent"; providerMessageId: string | null; outboundMessageId?: string | null }
    | { status: "failed"; errorCode: string; errorMessage: string; retryable: boolean }

export async function sendOutbound(input: OutboundSendInput): Promise<OutboundSendResult> {
    void input
    return { status: "failed", errorCode: WHATSAPP_IN_DEVELOPMENT, errorMessage: "Envio pelo WhatsApp em desenvolvimento", retryable: false }
}
