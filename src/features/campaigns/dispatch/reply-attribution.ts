import { Types } from "mongoose"
import { CampaignRecipient } from "@/lib/db/models/CampaignRecipient"
import { Message } from "@/lib/db/models/Message"
import { publishCompanyEvent } from "@/lib/pusher/channels"

/**
 * Resposta do cliente a uma campanha (regra do orquestrador antigo, `attributeReply`): a mensagem
 * citada que é de um destinatário; senão, o último envio de campanha ao contato nas 72 h ANTES da resposta.
 * Marca `respondeuEm` (uma vez) e liga a mensagem à campanha (`campanhaId`).
 *
 * Sem citação (ZC-90), "antes da resposta" é decidido por `pickRepliedSend`:
 * - limite: o fim do segundo da resposta (`at`, a Meta informa segundos inteiros), mas nunca depois da chegada dela ao
 *   CRM (`receivedAt`, relógio do servidor);
 * - horários do envio: os do canal guardados com o resultado idempotente — saída da requisição (`envioIniciadoEm`, o
 *   `POST /messages`) e aceite (`envioAceitoEm`); destinatário anterior aos campos usa `enviadoEm` (um só horário efetivo
 *   para filtrar e ordenar);
 * - "já podia ser respondido" = a primeira evidência do canal: o aceite OU a confirmação de entrega/leitura da Meta
 *   (`entregueEm`/`lidaEm`), o que vier antes — o retorno HTTP do envio pode chegar depois da entrega;
 * - vence o envio mais recente com evidência até o limite; só sem nenhum, o mais recente cuja requisição saiu até o
 *   limite e foi aceita depois (atravessou a chegada da resposta). Envio que saiu depois do limite nunca conta.
 */
export const REPLY_ATTRIBUTION_HOURS = 72

/** Fim (exclusivo) da janela de envios que a resposta pode responder: o fim do segundo em que ela chegou. */
export const replyWindowEnd = (at: Date): Date => new Date(Math.floor(at.getTime() / 1000) * 1000 + 1000)

/** Último instante (inclusivo) de envio que a resposta pode responder: o fim do segundo dela, limitado ao recebimento. */
export const replyWindowLast = (at: Date, receivedAt: Date | null): Date => {
    const endOfSecond = replyWindowEnd(at).getTime() - 1
    return new Date(receivedAt ? Math.min(endOfSecond, receivedAt.getTime()) : endOfSecond)
}

export interface SendTimes {
    enviadoEm?: Date | null
    envioIniciadoEm?: Date | null
    envioAceitoEm?: Date | null
    entregueEm?: Date | null
    lidaEm?: Date | null
}

const time = (value: Date | null | undefined) => (value ? new Date(value).getTime() : null)

/**
 * Horários efetivos do envio: `aceito` = a primeira evidência do canal (aceite, entrega ou leitura; legado: `enviadoEm`);
 * `chamada` = saída da requisição (sem ela, a própria evidência).
 */
export function effectiveSendTimes(send: SendTimes): { aceito: number | null; chamada: number | null } {
    const evidence = [time(send.envioAceitoEm) ?? time(send.enviadoEm), time(send.entregueEm), time(send.lidaEm)].filter((value): value is number => value !== null)
    const aceito = evidence.length ? Math.min(...evidence) : null
    const chamada = time(send.envioIniciadoEm)
    return { aceito, chamada: chamada !== null && aceito !== null ? Math.min(chamada, aceito) : (chamada ?? aceito) }
}

/** Envio que a resposta respondeu (regra no comentário do módulo), entre os da janela de 72 h. */
export function pickRepliedSend<T extends SendTimes>(sends: readonly T[], since: Date, last: Date): T | null {
    const lower = since.getTime()
    const upper = last.getTime()
    const rows = sends
        .map((send) => ({ send, ...effectiveSendTimes(send) }))
        .filter((row) => row.chamada !== null && row.chamada <= upper && (row.aceito ?? row.chamada) >= lower)
    const latest = (list: typeof rows, by: "aceito" | "chamada") => list.reduce<(typeof rows)[number] | null>((best, row) => (!best || (row[by] ?? 0) > (best[by] ?? 0) ? row : best), null)
    const accepted = rows.filter((row) => row.aceito !== null && row.aceito <= upper)
    return (accepted.length ? latest(accepted, "aceito") : latest(rows, "chamada"))?.send ?? null
}

export async function recordCampaignReply(input: { companyId: string; contactId: Types.ObjectId; quotedMessageId: string | null; messageId: Types.ObjectId; at: Date; receivedAt?: Date | null }): Promise<boolean> {
    const companyId = new Types.ObjectId(input.companyId)
    let recipient = input.quotedMessageId ? await CampaignRecipient.findOne({ companyId, providerMessageId: input.quotedMessageId }).lean() : null
    if (!recipient) {
        const since = new Date(input.at.getTime() - REPLY_ATTRIBUTION_HOURS * 3_600_000)
        // Candidatos do contato na janela (por qualquer dos horários); a escolha é pelo horário efetivo, em `pickRepliedSend`.
        const candidates = await CampaignRecipient.find({
            companyId,
            contactId: input.contactId,
            status: { $in: ["enviado", "entregue", "lida"] },
            $or: [{ enviadoEm: { $gte: since } }, { envioIniciadoEm: { $gte: since } }, { envioAceitoEm: { $gte: since } }, { entregueEm: { $gte: since } }, { lidaEm: { $gte: since } }],
        }).lean()
        recipient = pickRepliedSend(candidates, since, replyWindowLast(input.at, input.receivedAt ?? null))
    }
    if (!recipient) return false
    await Message.updateOne({ _id: input.messageId, companyId }, { $set: { campanhaId: recipient.campaignId } })
    const result = await CampaignRecipient.updateOne({ _id: recipient._id, companyId, respondeuEm: null }, { $set: { respondeuEm: input.at } })
    if (result.modifiedCount) await publishCompanyEvent({ companyId: input.companyId, filialId: null, event: "campaign-updated", payload: { campaignId: String(recipient.campaignId) } })
    return result.modifiedCount > 0
}
