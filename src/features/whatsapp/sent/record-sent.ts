import { Types } from "mongoose"
import { WhatsAppSentMessage, type SentMessageStatus } from "@/lib/db/models/WhatsAppSentMessage"
import { WhatsAppTemplate } from "@/lib/db/models/WhatsAppTemplate"
import { loggerFor } from "@/lib/logger"
import { normalizeCategory, type SendOrigin } from "../costs/constants"
import type { StatusEvent } from "../meta/webhook-parser"

/**
 * Registro das mensagens aceitas pela Meta (ZC-45, `whatsapp_sent_messages`): gravado por `sendOutbound` e avançado
 * pelo webhook de status. Base do consumo estimado por origem, categoria e número. Nunca lança.
 */

export interface RecordSentInput {
    companyId: string
    whatsappNumberId: string
    phoneNumberId: string
    wabaId: string
    providerMessageId: string
    origem: SendOrigin
    payload: { type: string; templateName?: string; language?: string }
    /** Categoria do template já conhecida pelo chamador (campanha); senão vem da cópia local dos templates. */
    templateCategoria?: string | null
    enviadaEm?: Date
}

/** Categoria de um template pela cópia local (WABA, nome e idioma); também usada no preenchimento retroativo (ZC-62). */
export async function templateCategoryByName(wabaId: string, name: string | null | undefined, language?: string | null): Promise<string | null> {
    if (!name) return null
    const filter: Record<string, unknown> = { wabaId, name }
    if (language) filter.language = language
    const template = await WhatsAppTemplate.findOne(filter).select({ category: 1 }).lean()
    return normalizeCategory(template?.category ?? null)
}

async function templateCategoryOf(input: RecordSentInput): Promise<string | null> {
    if (input.payload.type !== "template") return null
    if (input.templateCategoria) return normalizeCategory(input.templateCategoria)
    return templateCategoryByName(input.wabaId, input.payload.templateName, input.payload.language)
}

export async function recordSentMessage(input: RecordSentInput): Promise<void> {
    try {
        const companyId = new Types.ObjectId(input.companyId)
        await WhatsAppSentMessage.updateOne(
            { companyId, providerMessageId: input.providerMessageId },
            {
                $setOnInsert: {
                    companyId,
                    whatsappNumberId: new Types.ObjectId(input.whatsappNumberId),
                    phoneNumberId: input.phoneNumberId,
                    providerMessageId: input.providerMessageId,
                    origem: input.origem,
                    template: input.payload.type === "template",
                    templateCategoria: await templateCategoryOf(input),
                    reacao: input.payload.type === "reaction",
                    enviadaEm: input.enviadaEm ?? new Date(),
                    status: "enviada",
                    cobranca: null,
                },
            },
            { upsert: true },
        )
    } catch (error) {
        loggerFor({ companyId: input.companyId }).error({ err: error, providerMessageId: input.providerMessageId }, "[whatsapp] Envio aceito, mas o registro de custo não foi gravado")
    }
}

/** Status de onde se pode chegar a cada destino (só avança). */
const SENT_ADVANCES_FROM: Record<Exclude<SentMessageStatus, "enviada">, SentMessageStatus[]> = {
    entregue: ["enviada"],
    lida: ["enviada", "entregue"],
    falha: ["enviada", "entregue"],
}

/**
 * Webhook de status: avança o registro só para frente e grava a cobrança do primeiro `pricing` (mesmo fora de ordem),
 * em todas as empresas que cadastraram o número.
 */
export async function applySentStatus(companies: readonly Types.ObjectId[], event: StatusEvent, next: SentMessageStatus): Promise<void> {
    if (!companies.length) return
    const base = { companyId: { $in: [...companies] }, providerMessageId: event.id }
    if (next !== "enviada") {
        await WhatsAppSentMessage.updateMany({ ...base, status: { $in: SENT_ADVANCES_FROM[next] } }, { $set: { status: next } })
    }
    if (event.pricing) {
        await WhatsAppSentMessage.updateMany(
            { ...base, cobranca: null },
            { $set: { cobranca: { categoria: normalizeCategory(event.pricing.category), cobravel: event.pricing.billable, tipo: event.pricing.type } } },
        )
    }
}
