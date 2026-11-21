import { Types } from "mongoose"
import type { ICampaign } from "@/lib/db/models/Campaign"
import { CampaignRecipient } from "@/lib/db/models/CampaignRecipient"
import { Lead } from "@/lib/db/models/Lead"
import type { CampaignStatus } from "../constants"
import type { CampaignDispatchDto, DispatchProgressDto } from "../types"
import { dispatchStateOf, FINAL_STATUSES, isAutomaticPause, pauseReasonLabel, PUBLISHED_STATUSES, throttleReasonLabel, warningReasonLabel } from "../utils/dispatch"

const iso = (value: Date | string | null | undefined) => (value ? new Date(value).toISOString() : null)

/** Disparo (motor do CRM) → DTO das telas (lista, detalhe e dashboard). */
export function toDispatchDto(campaign: Pick<ICampaign, "disparo" | "status">, leads = 0, progresso: DispatchProgressDto | null = null): CampaignDispatchDto {
    const d = campaign.disparo ?? ({} as ICampaign["disparo"])
    const status = campaign.status as CampaignStatus
    // Encerrada: limitação e avisos do número deixam de valer para a campanha.
    const encerrada = FINAL_STATUSES.includes(status)
    const publicada = PUBLISHED_STATUSES.includes(status) || (encerrada && Boolean(d.iniciadoEm || progresso?.total)) || status === "ativa"
    return {
        publicada,
        estado: publicada ? dispatchStateOf(status) : null,
        progresso,
        pausa:
            status === "pausada" && d.pausa
                ? {
                      motivo: d.pausa.motivo,
                      texto: d.pausa.mensagem && isAutomaticPause(d.pausa.motivo) ? `${pauseReasonLabel(d.pausa.motivo)} ${d.pausa.mensagem}` : pauseReasonLabel(d.pausa.motivo),
                      automatica: isAutomaticPause(d.pausa.motivo),
                      desde: iso(d.pausa.desde),
                  }
                : null,
        limitacao: d.limitacao && !encerrada ? { motivo: d.limitacao.motivo, texto: throttleReasonLabel(d.limitacao.motivo), desde: iso(d.limitacao.desde)! } : null,
        aviso: d.aviso && !encerrada ? { motivo: d.aviso.motivo, texto: warningReasonLabel(d.aviso.motivo), detalhe: d.aviso.mensagem ?? null, em: iso(d.aviso.em)! } : null,
        iniciadoEm: iso(d.iniciadoEm),
        concluidoEm: iso(d.concluidoEm),
        atualizadoEm: iso(d.atualizadoEm),
        cancelados: d.cancelados ?? null,
        motivoConclusao: d.motivoConclusao ?? null,
        leads,
    }
}

/** Leads criados pelos envios de cada campanha (`campanhaOrigemId`). */
export async function leadsByCampaign(companyId: string, campaignIds: Types.ObjectId[]): Promise<Map<string, number>> {
    if (!campaignIds.length) return new Map()
    const rows = (await Lead.aggregate([
        { $match: { companyId: new Types.ObjectId(companyId), campanhaOrigemId: { $in: campaignIds } } },
        { $group: { _id: "$campanhaOrigemId", total: { $sum: 1 } } },
    ])) as Array<{ _id: Types.ObjectId; total: number }>
    return new Map(rows.map((row) => [String(row._id), row.total]))
}

/** Progresso do disparo de cada campanha, contado nos destinatários (sem contadores que desviem). */
export async function progressByCampaign(companyId: string, campaignIds: Types.ObjectId[], now = new Date()): Promise<Map<string, DispatchProgressDto>> {
    if (!campaignIds.length) return new Map()
    const rows = (await CampaignRecipient.aggregate([
        { $match: { companyId: new Types.ObjectId(companyId), campaignId: { $in: campaignIds } } },
        {
            $group: {
                _id: "$campaignId",
                total: { $sum: { $cond: [{ $eq: ["$status", "excluido"] }, 0, 1] } },
                pendentes: { $sum: { $cond: [{ $eq: ["$status", "pendente"] }, 1, 0] } },
                enviando: { $sum: { $cond: [{ $and: [{ $eq: ["$status", "pendente"] }, { $gt: ["$envio.reservadoAte", now] }] }, 1, 0] } },
                enviados: { $sum: { $cond: [{ $in: ["$status", ["enviado", "entregue", "lida"]] }, 1, 0] } },
                entregues: { $sum: { $cond: [{ $in: ["$status", ["entregue", "lida"]] }, 1, 0] } },
                lidas: { $sum: { $cond: [{ $eq: ["$status", "lida"] }, 1, 0] } },
                respostas: { $sum: { $cond: [{ $ne: [{ $ifNull: ["$respondeuEm", null] }, null] }, 1, 0] } },
                falhas: { $sum: { $cond: [{ $eq: ["$status", "falha"] }, 1, 0] } },
                falhasAposEnvio: { $sum: { $cond: [{ $and: [{ $eq: ["$status", "falha"] }, { $ne: [{ $ifNull: ["$providerMessageId", null] }, null] }] }, 1, 0] } },
                cancelados: { $sum: { $cond: [{ $eq: ["$status", "cancelado"] }, 1, 0] } },
                excluidos: { $sum: { $cond: [{ $eq: ["$status", "excluido"] }, 1, 0] } },
            },
        },
    ])) as Array<DispatchProgressDto & { _id: Types.ObjectId }>
    return new Map(rows.map(({ _id, ...progress }) => [String(_id), progress]))
}
