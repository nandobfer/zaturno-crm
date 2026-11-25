import { Campaign, type ICampaign } from "@/lib/db/models/Campaign"
import { CampaignRecipient } from "@/lib/db/models/CampaignRecipient"
import { recordAudit } from "@/lib/audit/record"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { loggerFor } from "@/lib/logger"
import type { DispatchAction } from "../utils/lifecycle"
import { replanFromNow } from "../services/campaign-goal-timing"
import { discardPendingChange } from "../services/campaign-change-discard"
import { releaseQuota } from "@/features/company-plan/services/plan-limits"
import { assertCampaignFitsPlan, campaignRecipientsCount, consumeCampaignDispatch } from "./plan-quota"
import { assertSpendAllows } from "@/features/whatsapp/costs/spend-guard"

/**
 * Iniciar agora, pausar, retomar, concluir e abortar o disparo — executados no CRM (o motor de
 * disparo obedece ao status gravado). Cada ação só vale a partir dos status permitidos
 * (`checkCampaignAction`) e grava com filtro pelo status lido: corrida com o motor ou com outra pessoa
 * vira 409. Concluir/abortar cancelam os pendentes. Auditado com o solicitante.
 */

const LABEL: Record<DispatchAction, string> = {
    start: "iniciar agora",
    pause: "pausar",
    resume: "retomar",
    complete: "concluir",
    abort: "abortar",
}

/** Destinatários ainda pendentes viram `cancelado` (conclusão antecipada ou aborto). */
export async function cancelPendingRecipients(companyId: string, campaign: Pick<ICampaign, "_id" | "companyId">): Promise<number> {
    const result = await CampaignRecipient.updateMany({ companyId: campaign.companyId, campaignId: campaign._id, status: "pendente" }, { $set: { status: "cancelado" } })
    loggerFor({ companyId }).info({ campaignId: String(campaign._id), cancelados: result.modifiedCount }, "[campaigns] Pendentes cancelados")
    return result.modifiedCount
}

function updateFor(campaign: ICampaign, action: DispatchAction, now: Date): { status: ICampaign["status"]; $set: Record<string, unknown> } {
    switch (action) {
        case "start":
            return { status: "em_disparo", $set: { status: "em_disparo", "agenda.inicio": now, "disparo.iniciadoEm": campaign.disparo?.iniciadoEm ?? now, "disparo.cursorEnvio": null } }
        case "pause":
            return { status: "pausada", $set: { status: "pausada", "disparo.pausa": { motivo: "REQUESTED", mensagem: null, desde: now }, "disparo.limitacao": null } }
        case "resume": {
            const status = campaign.disparo?.iniciadoEm ? "em_disparo" : "agendada"
            return { status, $set: { status, "disparo.pausa": null, "disparo.limitacao": null, "disparo.cursorEnvio": null } }
        }
        case "complete":
            return { status: "concluida", $set: { status: "concluida", "disparo.concluidoEm": now, "disparo.pausa": null, "disparo.limitacao": null, "disparo.lease": null } }
        case "abort":
            return { status: "abortada", $set: { status: "abortada", "disparo.concluidoEm": now, "disparo.pausa": null, "disparo.limitacao": null, "disparo.lease": null } }
    }
}

export async function runDispatchAction(ctx: CompanyContext, campaign: ICampaign, action: DispatchAction, now = new Date()): Promise<void> {
    const { status, $set } = updateFor(campaign, action, now)
    // Limites de gasto com WhatsApp (ZC-45): disparar e retomar conferem antes (409; no plano, `PLAN_LIMIT_REACHED`).
    if (action === "start" || action === "resume") {
        await assertSpendAllows({ companyId: String(ctx.companyId), whatsappNumberId: campaign.whatsappNumberId ? String(campaign.whatsappNumberId) : null, origem: "campanha", payload: "template", now })
    }
    // Limites do plano (ZC-12): disparar agora consome; retomar o que ainda não disparou só confere (o motor consome).
    const reservation = action === "start" ? await consumeCampaignDispatch(campaign, now) : null
    if (action === "resume" && !campaign.disparo?.iniciadoEm) await assertCampaignFitsPlan(String(ctx.companyId), await campaignRecipientsCount(campaign))
    const updated = (await Campaign.findOneAndUpdate(
        { _id: campaign._id, companyId: ctx.companyId, status: campaign.status },
        { $set: { ...$set, "disparo.atualizadoEm": now } },
        { returnDocument: "after" },
    ).lean()) as ICampaign | null
    if (!updated && reservation) await releaseQuota(reservation)
    if (!updated) throw new DomainError(409, "O disparo mudou enquanto você agia (o motor pode ter pausado ou concluído a campanha). A tela foi atualizada.", "STALE_CAMPAIGN")
    let cancelados: number | undefined
    if (action === "start") await replanFromNow(ctx, updated, now)
    if (action === "complete" || action === "abort") {
        cancelados = await cancelPendingRecipients(ctx.companyId, campaign)
        await Campaign.updateOne({ _id: campaign._id, companyId: ctx.companyId }, { $set: { "disparo.cancelados": cancelados } })
    }
    if (action === "abort") await discardPendingChange(ctx.companyId, updated, "abortada", ctx.auth.userId)
    await recordAudit({
        companyId: ctx.companyId,
        userId: ctx.auth.userId,
        authId: ctx.auth.authId,
        entidade: "Campanha",
        entidadeId: String(campaign._id),
        acao: action === "abort" ? "ABORTAR" : "ATUALIZAR",
        antes: { status: campaign.status },
        depois: { status, acao: LABEL[action], ...(cancelados !== undefined ? { cancelados } : {}) },
    })
    loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId }).info({ campaignId: String(campaign._id), acao: action, status }, "[campaigns] Ação de disparo")
}
