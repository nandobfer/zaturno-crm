import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Company } from "@/lib/db/models/Company"
import { Contact, type IContact } from "@/lib/db/models/Contact"
import { Conversation, type IConversation } from "@/lib/db/models/Conversation"
import { Message } from "@/lib/db/models/Message"
import { WhatsAppNumber, type ICoexistenceSync, type IWhatsAppNumber } from "@/lib/db/models/WhatsAppNumber"
import { integrationDebug } from "@/lib/integrations/debug"
import { loggerFor } from "@/lib/logger"
import { canonicalizeChannelNumber } from "@/features/clients/utils/phone"
import { messagePreviewText, previewKind } from "@/features/conversations/utils/message-text"
import { publishConversationUpdated } from "@/features/conversations/services/conversation-events"
import { WHATSAPP_NUMBER_EVENT } from "../constants"
import type { ContactSyncEvent, HistoryEvent, MetaWebhookMessage } from "../meta/webhook-parser"
import { publishWhatsAppEvent } from "../realtime"
import { normalizeInbound } from "./normalizer"
import { createUnidentified, routeInboundInCompany } from "./routing"

/**
 * Coexistência (ZC-81): contatos (`smb_app_state_sync`) e histórico (`history`) do app WhatsApp Business que a Meta manda
 * depois do pedido de sincronização feito na conexão pelo Cadastro incorporado. Entregues a cada empresa ativa com o
 * número ativo, como o resto do webhook, e com as regras do histórico do WhatsApp Web: não duplica (`canalMessageId`),
 * não cria lead, não aciona o agente, não abre a janela de 24 h, não soma não lidas e não notifica. Mídia só por
 * referência (baixada ao abrir). Contato removido no app não apaga o contato do CRM.
 */

/** Código da Meta quando a pessoa não autorizou compartilhar o histórico no celular. */
export const HISTORY_SHARING_DECLINED = 2593109

const dbg = integrationDebug("meta")
const onlyDigits = (value: string) => value.replace(/\D/g, "")

interface Target {
    companyId: Types.ObjectId
    number: IWhatsAppNumber
}

/** Cadastros ativos do número em empresas ativas (o mesmo número pode estar em várias). */
async function targetsOf(phoneNumberId: string): Promise<Target[]> {
    await dbConnect()
    const numbers = ((await WhatsAppNumber.find({ phoneNumberId }).lean()) as IWhatsAppNumber[]).filter((number) => number.ativo !== false)
    if (numbers.length === 0) return []
    const companies = (await Company.find({ _id: { $in: numbers.map((number) => number.companyId) }, ativa: true }).select({ _id: 1 }).lean()) as Array<{ _id: Types.ObjectId }>
    return companies.map((company) => ({ companyId: company._id, number: numbers.find((item) => String(item.companyId) === String(company._id))! }))
}

/**
 * Guarda da atualização do histórico, avaliada no próprio `updateOne` (os lotes chegam fora de ordem e em requisições
 * concorrentes): "recebendo" não sobrescreve estado final nem diminui o percentual; erro não desfaz "concluida". Só um
 * pedido novo (`syncCoexistenceOfNumber`, "solicitada") reinicia a sincronização.
 */
export function historyGuard(sync: Pick<ICoexistenceSync, "situacao" | "progresso">): Record<string, unknown> {
    const path = "coexistencia.historico"
    if (sync.situacao === "recebendo") {
        return {
            [`${path}.situacao`]: { $nin: ["concluida", "recusada", "falhou"] },
            ...(typeof sync.progresso === "number" ? { $or: [{ [`${path}.progresso`]: null }, { [`${path}.progresso`]: { $lte: sync.progresso } }] } : {}),
        }
    }
    if (sync.situacao === "falhou" || sync.situacao === "recusada") return { [`${path}.situacao`]: { $ne: "concluida" } }
    return {}
}

async function setSync(target: Target, field: "contatos" | "historico", sync: Omit<ICoexistenceSync, "atualizadoEm">) {
    if (!target.number.coexistencia) return
    const current = target.number.coexistencia[field]
    const result = await WhatsAppNumber.updateOne(
        { _id: target.number._id, companyId: target.companyId, ...(field === "historico" ? historyGuard(sync) : {}) },
        { $set: { [`coexistencia.${field}`]: { requestId: current?.requestId ?? null, ...sync, atualizadoEm: new Date() } } },
    )
    // Lote atrasado que não mudou nada (estado final ou percentual maior já gravado): sem evento.
    if (!result.matchedCount) return
    await publishWhatsAppEvent(String(target.companyId), WHATSAPP_NUMBER_EVENT, { numberId: String(target.number._id), acao: "atualizado" })
}

// ---------------------------------------------------------------------------
// Contatos do app
// ---------------------------------------------------------------------------

/** Cria o contato que não existe; o nome do app só entra quando o contato do CRM não tem nome. */
export async function applySyncedContact(companyId: Types.ObjectId, phone: string, name: string | null): Promise<"criado" | "atualizado" | "mantido"> {
    const celular = canonicalizeChannelNumber(onlyDigits(phone))
    if (!celular) return "mantido"
    const existing = (await Contact.find({ companyId, celular }).lean()) as IContact[]
    if (existing.length === 0) {
        await createUnidentified(companyId, celular, name)
        return "criado"
    }
    const trimmed = name?.trim().slice(0, 120)
    if (!trimmed) return "mantido"
    const unnamed = existing.filter((contact) => !contact.nome?.trim() || contact.nome.trim() === `+${celular}`)
    if (unnamed.length === 0) return "mantido"
    await Contact.updateMany({ companyId, _id: { $in: unnamed.map((contact) => contact._id) } }, { $set: { nome: trimmed } })
    return "atualizado"
}

export async function processContactSyncEvent(event: ContactSyncEvent): Promise<{ applied: number; failures: number }> {
    const targets = await targetsOf(event.phoneNumberId)
    let applied = 0
    let failures = 0
    for (const target of targets) {
        try {
            for (const contact of event.contacts) {
                if (contact.action === "remove") continue
                if ((await applySyncedContact(target.companyId, contact.phone, contact.name)) !== "mantido") applied += 1
            }
            await setSync(target, "contatos", { situacao: "concluida", motivo: null, progresso: null })
        } catch (error) {
            failures += 1
            loggerFor({ companyId: String(target.companyId) }).error({ err: error }, "[whatsapp] Falha ao aplicar contatos do app WhatsApp Business")
            dbg.error(`Contatos do app não aplicados na empresa ${String(target.companyId)}`, error)
        }
    }
    return { applied, failures }
}

// ---------------------------------------------------------------------------
// Histórico do app
// ---------------------------------------------------------------------------

/** Grava uma mensagem do histórico (sem lead, agente, não lidas, janela nem notificação). `null` = já existia. */
export async function importMetaHistoryMessage(target: Target, contact: string, raw: MetaWebhookMessage): Promise<Types.ObjectId | null> {
    const inbound = normalizeInbound(raw)
    if (inbound.reaction) return null
    if (await Message.exists({ companyId: target.companyId, canalMessageId: inbound.channelMessageId })) return null
    const celular = canonicalizeChannelNumber(onlyDigits(contact))
    // Mesma canonização dos dois lados (9º dígito no Brasil): o cliente nunca vira "enviada pelo celular".
    const sender = onlyDigits(raw.from ?? "")
    const fromMe = celular ? canonicalizeChannelNumber(sender) !== celular : sender !== onlyDigits(contact)
    const { conversation } = await routeInboundInCompany({ companyId: target.companyId, celular, displayName: null, phoneNumberId: target.number.phoneNumberId, whatsappNumberId: target.number._id })
    const at = inbound.receivedAt
    try {
        await Message.create({
            companyId: target.companyId,
            conversationId: conversation._id,
            direcao: fromMe ? "saida" : "entrada",
            autor: fromMe ? "usuario" : "cliente",
            userId: null,
            ...(fromMe ? { enviadaPeloCelular: true } : {}),
            tipo: inbound.tipo,
            conteudo: inbound.conteudo,
            status: fromMe ? "enviada" : "recebida",
            canalMessageId: inbound.channelMessageId,
            enviadaEm: at,
            ...(fromMe ? {} : { recebidaEm: at }),
            whatsappNumberId: target.number._id,
        })
    } catch (error) {
        if ((error as { code?: number }).code === 11000) return null
        throw error
    }
    // Só a mensagem mais nova vira a prévia da conversa (o histórico chega fora de ordem).
    await Conversation.updateOne(
        { _id: conversation._id, $or: [{ ultimaMensagemEm: null }, { ultimaMensagemEm: { $lt: at } }] },
        { $set: { ultimaMensagemEm: at, ultimaMensagemPrevia: messagePreviewText(inbound.tipo, inbound.conteudo).slice(0, 140), ultimaMensagemTipo: previewKind(inbound.tipo, inbound.conteudo) } },
    )
    if (fromMe) await Conversation.updateOne({ _id: conversation._id }, { $max: { ultimoOutboundEm: at } })
    else await Conversation.updateOne({ _id: conversation._id }, { $max: { ultimaInteracaoClienteEm: at } })
    return conversation._id
}

export async function processHistoryEvent(event: HistoryEvent): Promise<{ imported: number; failures: number }> {
    const targets = await targetsOf(event.phoneNumberId)
    let imported = 0
    let failures = 0
    for (const target of targets) {
        try {
            if (event.error) {
                const declined = event.error.code === HISTORY_SHARING_DECLINED
                await setSync(target, "historico", {
                    situacao: declined ? "recusada" : "falhou",
                    motivo: declined ? "O compartilhamento do histórico foi recusado no app WhatsApp Business." : `A Meta não enviou o histórico: ${event.error.message ?? `erro ${event.error.code ?? "desconhecido"}`}`,
                    progresso: null,
                })
                continue
            }
            const touched = new Set<string>()
            for (const thread of event.threads) {
                for (const message of thread.messages) {
                    const conversationId = await importMetaHistoryMessage(target, thread.contact, message)
                    if (conversationId) {
                        imported += 1
                        touched.add(String(conversationId))
                    }
                }
            }
            // Um aviso por conversa do lote (não por mensagem).
            for (const id of touched) {
                const conversation = (await Conversation.findOne({ _id: new Types.ObjectId(id), companyId: target.companyId }).lean()) as IConversation | null
                if (conversation) await publishConversationUpdated(conversation)
            }
            const progress = event.progress === null ? null : Math.max(0, Math.min(100, Math.round(event.progress)))
            await setSync(target, "historico", { situacao: progress === 100 ? "concluida" : "recebendo", motivo: null, progresso: progress })
            loggerFor({ companyId: String(target.companyId) }).info({ numberId: String(target.number._id), mensagens: touched.size, progresso: progress }, "[whatsapp] Lote do histórico do app importado")
        } catch (error) {
            failures += 1
            loggerFor({ companyId: String(target.companyId) }).error({ err: error }, "[whatsapp] Falha ao importar o histórico do app WhatsApp Business")
            dbg.error(`Histórico do app não importado na empresa ${String(target.companyId)}`, error)
        }
    }
    return { imported, failures }
}
