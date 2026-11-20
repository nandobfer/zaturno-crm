import { Types } from "mongoose"
import { Campaign, type ICampaign } from "@/lib/db/models/Campaign"
import { recordAudit } from "@/lib/audit/record"
import { SYSTEM_USER } from "@/lib/db/plugins/audit.plugin"
import { loggerFor } from "@/lib/logger"
import { campaignSituation } from "../utils/campaign-situation"

/**
 * Descarte automático da alteração pendente (#293) quando a campanha é abortada ou fica Encerrada (data fim
 * passada). Não há agendador: o "encerrada" é percebido na leitura (lista e detalhe) e o "abortada" na ação. Idempotente: condicionado à alteração que estava pendente.
 */

export type DiscardReason = "abortada" | "encerrada"

/** A campanha terminou com uma alteração pendente: o motivo do descarte (`null` = nada a descartar). */
export function discardReasonOf(campaign: Pick<ICampaign, "status" | "periodo" | "alteracaoPendente">): DiscardReason | null {
    if (!campaign.alteracaoPendente) return null
    if (campaign.status === "abortada") return "abortada"
    return campaignSituation(campaign.status, campaign.periodo?.fim) === "concluida" ? "encerrada" : null
}

/** Descarta e registra no histórico; `userId` = quem abortou (sem ele, o item fica como do sistema). */
export async function discardPendingChange(companyId: string, campaign: Pick<ICampaign, "_id" | "alteracaoPendente">, reason: DiscardReason, userId?: string | null): Promise<boolean> {
    const pending = campaign.alteracaoPendente
    if (!pending) return false
    const result = await Campaign.updateOne(
        { _id: campaign._id, companyId, "alteracaoPendente.enviadaEm": pending.enviadaEm },
        {
            $set: { alteracaoPendente: null },
            $push: { aprovacao: { acao: `alteracao_descartar_${reason}`, userId: userId ? new Types.ObjectId(userId) : null, observacao: null, em: new Date() } },
        },
    )
    if (!result.modifiedCount) return false
    await recordAudit({
        companyId,
        userId: userId ?? SYSTEM_USER,
        entidade: "Campanha",
        entidadeId: String(campaign._id),
        acao: "ATUALIZAR",
        antes: { alteracaoPendente: { enviadaEm: pending.enviadaEm } },
        depois: { alteracaoPendente: null, descartada: reason },
    })
    loggerFor({ companyId }).info({ campaignId: String(campaign._id), motivo: reason }, "[campaigns] Alteração pendente descartada")
    return true
}

/** Leitura: descarta as alterações de campanhas que terminaram (true = algo mudou, releia). */
export async function discardEndedChanges(companyId: string, campaigns: ReadonlyArray<Pick<ICampaign, "_id" | "status" | "periodo" | "alteracaoPendente">>): Promise<boolean> {
    let changed = false
    for (const campaign of campaigns) {
        const reason = discardReasonOf(campaign)
        if (reason && (await discardPendingChange(companyId, campaign, reason))) changed = true
    }
    return changed
}
