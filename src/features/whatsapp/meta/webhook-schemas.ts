import { z } from "zod"

/**
 * Contrato do webhook público da Meta (rota e especificação OpenAPI usam os mesmos schemas).
 * Formato oficial: https://developers.facebook.com/docs/whatsapp/cloud-api/webhooks
 */

export const metaWebhookVerifyQuerySchema = z.object({
    "hub.mode": z.literal("subscribe").meta({ description: "Sempre `subscribe`" }),
    "hub.verify_token": z.string().min(1).meta({ description: "Token de verificação da integração Meta" }),
    "hub.challenge": z.string().min(1).meta({ description: "Valor devolvido em texto puro quando o token confere" }),
})

export const metaWebhookBodySchema = z
    .object({
        object: z.literal("whatsapp_business_account"),
        entry: z.array(
            z.object({
                id: z.string().meta({ description: "WABA (conta do WhatsApp Business)" }),
                changes: z.array(
                    z.object({
                        field: z.string().meta({ description: "messages, message_template_status_update, message_template_quality_update, template_category_update, account_update, account_review_update, phone_number_quality_update…" }),
                        value: z.record(z.string(), z.unknown()),
                    }),
                ),
            }),
        ),
    })
    .meta({
        example: {
            object: "whatsapp_business_account",
            entry: [
                {
                    id: "102290129340398",
                    changes: [
                        {
                            field: "messages",
                            value: {
                                messaging_product: "whatsapp",
                                metadata: { display_phone_number: "15550783881", phone_number_id: "106540352242922" },
                                contacts: [{ profile: { name: "Ana" }, wa_id: "5541999999999" }],
                                messages: [{ from: "5541999999999", id: "wamid.HBgN...", timestamp: "1749416383", type: "text", text: { body: "Olá" } }],
                            },
                        },
                    ],
                },
            ],
        },
    })

/** Resposta do POST: `recebido` = assinatura válida (o processamento segue depois da resposta). */
export const metaWebhookResponseSchema = z.object({ received: z.boolean(), outcome: z.enum(["recebido", "assinatura_invalida"]) })
