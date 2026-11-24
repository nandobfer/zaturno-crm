import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { SalesSettings, type DocumentSendRule, type ISalesSettings } from "@/lib/db/models/SalesSettings"
import { Conversation, type IConversation } from "@/lib/db/models/Conversation"
import { WhatsAppNumber } from "@/lib/db/models/WhatsAppNumber"
import { recordAudit } from "@/lib/audit/record"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { loggerFor } from "@/lib/logger"
import { publishWhatsAppEvent } from "@/features/whatsapp/realtime"
import { requireCompanyNumber } from "@/features/whatsapp/numbers/credentials"
import { sendingNumberProblem } from "@/features/whatsapp/numbers/sending-number"
import { SALES_SETTINGS_EVENT, type DocumentSendingInput } from "../schemas"
import type { DocumentSendingDto } from "../types"

/**
 * Envio de propostas e cotações pelo WhatsApp (Configurações › Vendas, ZC-37). Não existe número padrão: a empresa
 * escolhe o número de envio e a regra para quem já tem conversa (`conversa_recente`: a conversa mais recente do
 * contato num número ativo; `numero_configurado`: sempre o número escolhido). Sem documento: sem número,
 * `conversa_recente`.
 */

const DEFAULT_RULE: DocumentSendRule = "conversa_recente"

async function stored(companyId: string): Promise<{ whatsappNumberId: string | null; regra: DocumentSendRule }> {
    await dbConnect()
    const doc = (await SalesSettings.findOne({ companyId: new Types.ObjectId(companyId) }).select("envioDocumentos").lean()) as Pick<ISalesSettings, "envioDocumentos"> | null
    return { whatsappNumberId: doc?.envioDocumentos?.whatsappNumberId ? String(doc.envioDocumentos.whatsappNumberId) : null, regra: doc?.envioDocumentos?.regra ?? DEFAULT_RULE }
}

export async function getDocumentSending(ctx: CompanyContext): Promise<DocumentSendingDto> {
    const current = await stored(ctx.companyId)
    const check = await sendingNumberProblem(ctx.companyId, current.whatsappNumberId)
    return { ...current, avisoNumero: check.ok ? null : check.problema, podeEditar: ctx.can("settings.sales.preferences.edit") }
}

export async function updateDocumentSending(ctx: CompanyContext, input: DocumentSendingInput): Promise<DocumentSendingDto> {
    if (input.whatsappNumberId) await requireCompanyNumber(ctx.companyId, input.whatsappNumberId)
    const before = await stored(ctx.companyId)
    const saved = (await SalesSettings.findOneAndUpdate(
        { companyId: new Types.ObjectId(ctx.companyId) },
        {
            $set: { envioDocumentos: { whatsappNumberId: input.whatsappNumberId ? new Types.ObjectId(input.whatsappNumberId) : null, regra: input.regra }, updatedAt: new Date() },
            $setOnInsert: { companyId: new Types.ObjectId(ctx.companyId) },
        },
        { upsert: true, returnDocument: "after" },
    ).lean()) as ISalesSettings
    await recordAudit({
        companyId: ctx.companyId,
        userId: ctx.auth.userId,
        authId: ctx.auth.authId,
        entidade: "ConfiguracaoVendas",
        entidadeId: String(saved._id),
        acao: "ATUALIZAR",
        antes: { envioDocumentos: before },
        depois: { envioDocumentos: input },
    })
    loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId }).info({ envioDocumentos: input }, "[sales-settings] Envio de propostas e cotações atualizado")
    await publishWhatsAppEvent(ctx.companyId, SALES_SETTINGS_EVENT, {})
    return getDocumentSending(ctx)
}

const NO_SENDING_NUMBER = (problema: string) => new DomainError(409, `${problema} Ajuste em Configurações › Vendas › Envio pelo WhatsApp.`, "DOCUMENT_SENDING_NUMBER_UNAVAILABLE")

/**
 * Número pelo qual a proposta ou a cotação vai ao contato: pela regra, a conversa mais recente do contato num
 * número ativo; senão (ou com `numero_configurado`), o número configurado — ausente, desativado ou removido → 409
 * com a mensagem acionável.
 */
export async function documentNumberFor(companyId: string, contactId: Types.ObjectId | string): Promise<string> {
    const config = await stored(companyId)
    if (config.regra === "conversa_recente") {
        const companyObjectId = new Types.ObjectId(companyId)
        const conversations = (await Conversation.find({ companyId: companyObjectId, contactId: new Types.ObjectId(String(contactId)), whatsappNumberId: { $ne: null } })
            .sort({ ultimaMensagemEm: -1 })
            .select("whatsappNumberId")
            .lean()) as Array<Pick<IConversation, "whatsappNumberId">>
        if (conversations.length) {
            const active = await WhatsAppNumber.find({ companyId: companyObjectId, _id: { $in: conversations.map((item) => item.whatsappNumberId) }, ativo: { $ne: false } }).select("_id").lean()
            const activeIds = new Set(active.map((row) => String(row._id)))
            const recent = conversations.find((item) => activeIds.has(String(item.whatsappNumberId)))
            if (recent) return String(recent.whatsappNumberId)
        }
    }
    const check = await sendingNumberProblem(companyId, config.whatsappNumberId)
    if (!check.ok) throw NO_SENDING_NUMBER(check.problema)
    return check.numberId
}
