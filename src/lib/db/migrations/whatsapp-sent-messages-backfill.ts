import mongoose, { Types } from "mongoose"
import { Campaign } from "@/lib/db/models/Campaign"
import { CampaignRecipient } from "@/lib/db/models/CampaignRecipient"
import { Message } from "@/lib/db/models/Message"
import { WhatsAppNumber } from "@/lib/db/models/WhatsAppNumber"
import { WhatsAppSendAttempt } from "@/lib/db/models/WhatsAppSendAttempt"
import { WhatsAppSentMessage, type ISentMessageBilling, type SentMessageStatus } from "@/lib/db/models/WhatsAppSentMessage"
import { logger, loggerFor } from "@/lib/logger"
import { normalizeCategory, type SendOrigin } from "@/features/whatsapp/costs/constants"
import { templateCategoryByName } from "@/features/whatsapp/sent/record-sent"
import type { Migration } from "./index"

/**
 * Preenchimento retroativo do registro de envios (ZC-62, issue #131): os envios pela Meta feitos antes da entrada no ar
 * do registro (ZC-45) passam a contar no consumo estimado. Fontes, por empresa e só com números Meta da própria empresa:
 * destinatários de campanha (com a cobrança informada pela Meta), mensagens de saída das conversas e tentativas de envio
 * aceitas (que expiram em 7 dias). Sem duplicar pelo `providerMessageId` e sem sobrescrever registro existente
 * (`$setOnInsert`); WhatsApp Web, reações e falhas ficam de fora. Roda UMA vez (marcador em `schema_migrations`).
 */

const MARKER = "whatsapp-sent-messages-backfill"

export interface BackfillNumber {
    id: string
    phoneNumberId: string
    wabaId: string
}

export interface BackfillRecipient {
    providerMessageId: string | null
    status: string
    enviadoEm: Date | null
    cobranca: { categoria?: string | null; cobravel?: boolean } | null
    campaign: { whatsappNumberId: string | null; categoria: string | null } | null
}

export interface BackfillMessage {
    canalMessageId: string | null
    whatsappNumberId: string | null
    autor: string
    campanhaId: string | null
    tipo: string
    status: string
    enviadaEm: Date
    templateCategoria: string | null
}

export interface BackfillAttempt {
    phoneNumberId: string
    idempotencyKey: string
    payloadType: string | null
    template: boolean
    providerMessageId: string | null
    em: Date
}

export interface BackfillRecord {
    whatsappNumberId: string
    phoneNumberId: string
    providerMessageId: string
    origem: SendOrigin
    template: boolean
    templateCategoria: string | null
    reacao: false
    enviadaEm: Date
    status: SentMessageStatus
    cobranca: ISentMessageBilling | null
}

const RECIPIENT_STATUS: Record<string, SentMessageStatus | undefined> = { enviado: "enviada", entregue: "entregue", lida: "lida" }
const MESSAGE_STATUS: Record<string, SentMessageStatus | undefined> = { enviando: "enviada", enviada: "enviada", entregue: "entregue", lida: "lida" }

function messageOrigin(message: Pick<BackfillMessage, "autor" | "campanhaId">): SendOrigin {
    if (message.campanhaId) return "campanha"
    if (message.autor === "agente") return "agente"
    if (message.autor === "usuario") return "manual"
    if (message.autor === "sistema") return "automatico"
    return "outros"
}

/**
 * Registros a gravar de uma empresa (puro). Prioridade pelo mesmo `wamid`: destinatário de campanha (traz a cobrança),
 * mensagem da conversa e, por último, a tentativa de envio. Número fora da lista (outra empresa, WhatsApp Web ou
 * excluído) não entra.
 */
export function planSentBackfill(input: { numbers: readonly BackfillNumber[]; recipients: readonly BackfillRecipient[]; messages: readonly BackfillMessage[]; attempts: readonly BackfillAttempt[] }): BackfillRecord[] {
    const byId = new Map(input.numbers.map((number) => [number.id, number]))
    const byPhone = new Map(input.numbers.map((number) => [number.phoneNumberId, number]))
    const records = new Map<string, BackfillRecord>()
    const add = (record: BackfillRecord) => {
        if (!records.has(record.providerMessageId)) records.set(record.providerMessageId, record)
    }

    for (const recipient of input.recipients) {
        const number = recipient.campaign?.whatsappNumberId ? byId.get(recipient.campaign.whatsappNumberId) : undefined
        const status = RECIPIENT_STATUS[recipient.status]
        if (!recipient.providerMessageId || !recipient.enviadoEm || !number || !status) continue
        const cobranca = recipient.cobranca && typeof recipient.cobranca.cobravel === "boolean" ? { categoria: normalizeCategory(recipient.cobranca.categoria), cobravel: recipient.cobranca.cobravel, tipo: null } : null
        add({ whatsappNumberId: number.id, phoneNumberId: number.phoneNumberId, providerMessageId: recipient.providerMessageId, origem: "campanha", template: true, templateCategoria: normalizeCategory(recipient.campaign?.categoria), reacao: false, enviadaEm: recipient.enviadoEm, status, cobranca })
    }
    for (const message of input.messages) {
        const number = message.whatsappNumberId ? byId.get(message.whatsappNumberId) : undefined
        const status = MESSAGE_STATUS[message.status]
        if (!message.canalMessageId || !number || !status || message.tipo === "reaction") continue
        const template = message.tipo === "template"
        add({ whatsappNumberId: number.id, phoneNumberId: number.phoneNumberId, providerMessageId: message.canalMessageId, origem: messageOrigin(message), template, templateCategoria: template ? normalizeCategory(message.templateCategoria) : null, reacao: false, enviadaEm: message.enviadaEm, status, cobranca: null })
    }
    for (const attempt of input.attempts) {
        const number = byPhone.get(attempt.phoneNumberId)
        if (!attempt.providerMessageId || !number || attempt.payloadType === "reaction") continue
        add({ whatsappNumberId: number.id, phoneNumberId: number.phoneNumberId, providerMessageId: attempt.providerMessageId, origem: attempt.idempotencyKey.startsWith("campaign:") ? "campanha" : "outros", template: attempt.template, templateCategoria: null, reacao: false, enviadaEm: attempt.em, status: "enviada", cobranca: null })
    }
    return [...records.values()]
}

const str = (value: unknown) => (value ? String(value) : null)

async function loadCompanySources(companyId: Types.ObjectId, numbers: readonly BackfillNumber[]) {
    const campaigns = (await Campaign.find({ companyId }).select({ whatsappNumberId: 1, "template.categoria": 1 }).lean()) as Array<{ _id: Types.ObjectId; whatsappNumberId?: Types.ObjectId | null; template?: { categoria?: string | null } | null }>
    const campaignOf = new Map(campaigns.map((campaign) => [String(campaign._id), { whatsappNumberId: str(campaign.whatsappNumberId), categoria: campaign.template?.categoria ?? null }]))
    const recipients = (await CampaignRecipient.find({ companyId, providerMessageId: { $ne: null } }).select({ campaignId: 1, providerMessageId: 1, status: 1, enviadoEm: 1, cobranca: 1 }).lean()) as unknown as Array<{ campaignId: Types.ObjectId; providerMessageId: string; status: string; enviadoEm?: Date | null; cobranca?: BackfillRecipient["cobranca"] }>
    const rawMessages = (await Message.find({ companyId, direcao: "saida", canalMessageId: { $ne: null }, whatsappNumberId: { $in: numbers.map((number) => new Types.ObjectId(number.id)) } })
        .select({ canalMessageId: 1, whatsappNumberId: 1, autor: 1, campanhaId: 1, tipo: 1, status: 1, enviadaEm: 1, "conteudo.templateName": 1, "conteudo.language": 1 })
        .lean()) as unknown as Array<{ canalMessageId: string; whatsappNumberId: Types.ObjectId; autor: string; campanhaId?: Types.ObjectId | null; tipo: string; status: string; enviadaEm: Date; conteudo?: { templateName?: string; language?: string } }>
    const wabaOf = new Map(numbers.map((number) => [number.id, number.wabaId]))
    const categories = new Map<string, string | null>()
    const messages: BackfillMessage[] = []
    for (const message of rawMessages) {
        let templateCategoria: string | null = null
        if (message.tipo === "template") {
            const waba = wabaOf.get(String(message.whatsappNumberId)) ?? ""
            const key = `${waba}|${message.conteudo?.templateName ?? ""}|${message.conteudo?.language ?? ""}`
            if (!categories.has(key)) categories.set(key, await templateCategoryByName(waba, message.conteudo?.templateName, message.conteudo?.language))
            templateCategoria = categories.get(key) ?? null
        }
        messages.push({ canalMessageId: message.canalMessageId, whatsappNumberId: String(message.whatsappNumberId), autor: message.autor, campanhaId: str(message.campanhaId), tipo: message.tipo, status: message.status, enviadaEm: message.enviadaEm, templateCategoria })
    }
    const attempts = (await WhatsAppSendAttempt.find({ companyId, "result.status": "sent", phoneNumberId: { $in: numbers.map((number) => number.phoneNumberId) } })
        .select({ phoneNumberId: 1, idempotencyKey: 1, payloadType: 1, template: 1, "result.providerMessageId": 1, updatedAt: 1, createdAt: 1 })
        .lean()) as unknown as Array<{ phoneNumberId: string; idempotencyKey: string; payloadType?: string | null; template?: boolean; result?: { providerMessageId?: string | null }; updatedAt?: Date; createdAt?: Date }>
    return {
        recipients: recipients.map((row) => ({ providerMessageId: row.providerMessageId, status: row.status, enviadoEm: row.enviadoEm ?? null, cobranca: row.cobranca ?? null, campaign: campaignOf.get(String(row.campaignId)) ?? null })),
        messages,
        attempts: attempts.flatMap((row) => {
            const em = row.updatedAt ?? row.createdAt
            return em ? [{ phoneNumberId: row.phoneNumberId, idempotencyKey: row.idempotencyKey, payloadType: row.payloadType ?? null, template: Boolean(row.template), providerMessageId: row.result?.providerMessageId ?? null, em }] : []
        }),
    }
}

/** Grava os envios anteriores ao registro; devolve quantos registros novos entraram. */
export async function backfillSentMessages(): Promise<number> {
    const db = mongoose.connection.db
    if (!db) return 0
    const markers = db.collection<{ _id: string; em: Date }>("schema_migrations")
    if (await markers.findOne({ _id: MARKER })) return 0

    const companyIds = (await WhatsAppNumber.distinct("companyId")) as Types.ObjectId[]
    let inserted = 0
    for (const companyId of companyIds) {
        const id = String(companyId)
        // Números Meta da própria empresa (inclusive inativos: o envio antigo custou do mesmo jeito).
        const numbers = ((await WhatsAppNumber.find({ companyId }).select({ phoneNumberId: 1, wabaId: 1 }).lean()) as Array<{ _id: Types.ObjectId; phoneNumberId: string; wabaId: string }>).map((number) => ({ id: String(number._id), phoneNumberId: number.phoneNumberId, wabaId: number.wabaId }))
        if (!numbers.length) continue
        const records = planSentBackfill({ numbers, ...(await loadCompanySources(companyId, numbers)) })
        let companyInserted = 0
        for (const record of records) {
            const result = await WhatsAppSentMessage.updateOne(
                { companyId, providerMessageId: record.providerMessageId },
                { $setOnInsert: { ...record, companyId, whatsappNumberId: new Types.ObjectId(record.whatsappNumberId), retroativo: true } },
                { upsert: true },
            )
            companyInserted += result.upsertedCount ?? 0
        }
        if (companyInserted) loggerFor({ companyId: id }).info({ inseridos: companyInserted, candidatos: records.length }, "[migration] Envios anteriores ao registro de custo preenchidos")
        inserted += companyInserted
    }

    await markers.updateOne({ _id: MARKER }, { $setOnInsert: { em: new Date() } }, { upsert: true })
    return inserted
}

export const whatsappSentMessagesBackfillMigration: Migration = {
    name: MARKER,
    async run() {
        try {
            await backfillSentMessages()
        } catch (err) {
            logger.error({ err }, "[migration] Falha ao preencher os envios anteriores ao registro de custo do WhatsApp")
        }
    },
}
