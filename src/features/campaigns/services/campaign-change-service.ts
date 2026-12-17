import { Types } from "mongoose"
import { Campaign, type ICampaign } from "@/lib/db/models/Campaign"
import { CampaignRecipient } from "@/lib/db/models/CampaignRecipient"
import { Client } from "@/lib/db/models/Client"
import { createAuditContext } from "@/lib/db/plugins/audit.plugin"
import { recordAudit } from "@/lib/audit/record"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { loggerFor } from "@/lib/logger"
import type { CampaignChangeData, CampaignChangeInput } from "../schemas"
import type { CampaignDetailDto } from "../types"
import { changedKeys, changeOf, periodEndIssue, scheduleLocked, type ChangeKey } from "../utils/campaign-change"
import { campaignSituation } from "../utils/campaign-situation"
import { checkChangeAction, type ChangeAction } from "../utils/lifecycle"
import { campaignChangeLines, storedChange } from "./campaign-change-dto"
import { inputOf } from "./campaign-dto"
import { assertSalesAgentAvailable } from "@/features/sales-agent/services/availability"
import { assertOfferAvailable, editModeInput, findCampaign, getCampaign, goalsDocument, publish, toDocument } from "./campaign-service"

/**
 * Alteração de campanha em andamento (Em envio, Pausada, Ativa — #293). A alteração fica num subdocumento
 * (`alteracaoPendente`) e a campanha segue com a versão aprovada até alguém aprovar: aprovar aplica os
 * campos e recalcula os responsáveis dos destinatários pendentes. Devolver ou retirar descartam a alteração.
 */

const SCHEDULE_KEYS: readonly ChangeKey[] = ["agenda.janela", "agenda.porMinuto"]
const STALE = () => new DomainError(409, "A alteração foi aprovada, devolvida ou retirada por outra pessoa. Atualize a campanha.", "STALE_CHANGE")

function check(ctx: CompanyContext, campaign: ICampaign, action: ChangeAction, extra: { observacao?: string; justificativa?: string } = {}) {
    const result = checkChangeAction(action, {
        ...editModeInput(ctx, campaign),
        enviadaPor: campaign.alteracaoPendente ? String(campaign.alteracaoPendente.enviadaPor) : null,
        ...extra,
    })
    if (!result.ok) throw new DomainError(result.status, result.message, result.code)
    return result
}

/** A versão aprovada e a alteração com a oferta/produtos no formato gravado (para revalidar a oferta). */
const withOffer = (campaign: ICampaign, change: CampaignChangeInput) =>
    ({ ...campaign, oferta: { modo: change.oferta?.modo ?? "nenhuma", productIds: (change.oferta?.productIds ?? []).map((id) => new Types.ObjectId(id)) }, offerId: change.oferta?.modo === "oferta" && change.offerId ? new Types.ObjectId(change.offerId) : null }) as ICampaign

/**
 * Regras que valem para enviar e para aprovar: data fim a partir de hoje, janela e velocidade travadas na
 * Ativa, metas válidas e — se a oferta mudou — oferta ativa com produto com preço ou produtos avulsos ativos.
 */
async function validateChange(ctx: CompanyContext, campaign: ICampaign, change: CampaignChangeInput): Promise<ChangeKey[]> {
    const keys = changedKeys(changeOf(inputOf(campaign)), change)
    if (!keys.length) throw new DomainError(422, "Nada mudou: altere ao menos um campo antes de enviar a alteração.", "NO_CHANGES")
    const endIssue = periodEndIssue(change.periodo.fim, campaign.periodo?.inicio)
    if (endIssue) throw new DomainError(422, endIssue, "INVALID_PERIOD")
    if (scheduleLocked(campaignSituation(campaign.status, campaign.periodo?.fim)) && keys.some((key) => SCHEDULE_KEYS.includes(key))) {
        throw new DomainError(422, "Os envios desta campanha já terminaram: a janela diária e a velocidade não mudam mais.", "FIELD_LOCKED")
    }
    if (keys.includes("metas")) await goalsDocument(ctx, change.metas ?? [], campaign.metas)
    if (keys.includes("oferta")) await assertOfferAvailable(ctx, withOffer(campaign, change))
    // Passar a "Agente Atendente" (ZC-90) exige o agente disponível, ao enviar e ao aprovar.
    if (keys.includes("alocacao.modo") && change.alocacao.modo === "agente") await assertSalesAgentAvailable(ctx.companyId)
    return keys
}

async function audit(ctx: CompanyContext, campaign: ICampaign, acao: "ATUALIZAR" | "APROVAR" | "DEVOLVER", depois: Record<string, unknown>) {
    await recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade: "Campanha", entidadeId: String(campaign._id), acao, antes: { status: campaign.status }, depois: { status: campaign.status, ...depois } })
}

const historyItem = (ctx: CompanyContext, acao: string, observacao: string | null = null, extra: Record<string, unknown> = {}) => ({
    acao,
    userId: new Types.ObjectId(ctx.auth.userId),
    observacao,
    em: new Date(),
    ...extra,
})

/** Enviar a alteração para aprovação: a campanha continua igual e ganha o selo. */
export async function submitChange(ctx: CompanyContext, id: string, change: CampaignChangeData): Promise<CampaignDetailDto> {
    const campaign = await findCampaign(ctx, id)
    check(ctx, campaign, "submit")
    const keys = await validateChange(ctx, campaign, change)
    const result = await Campaign.updateOne(
        { _id: campaign._id, companyId: ctx.companyId, status: campaign.status, alteracaoPendente: null },
        {
            $set: { alteracaoPendente: { campos: change, enviadaPor: new Types.ObjectId(ctx.auth.userId), enviadaEm: new Date() } },
            $push: { aprovacao: historyItem(ctx, "alteracao_enviar") },
            _auditContext: createAuditContext(ctx.auth.authId),
        },
    )
    if (!result.modifiedCount) throw new DomainError(409, "A campanha mudou ou já tem uma alteração aguardando aprovação. Atualize a campanha.", "CHANGE_PENDING")
    await audit(ctx, campaign, "ATUALIZAR", { alteracao: "enviada", campos: keys })
    await publish(ctx, campaign)
    return getCampaign(ctx, id)
}

/** Devolver (observação ≥ 5) ou retirar (só quem enviou): a alteração é descartada e a campanha não muda. */
export async function closeChange(ctx: CompanyContext, id: string, action: "return" | "withdraw", observacao?: string): Promise<CampaignDetailDto> {
    const campaign = await findCampaign(ctx, id)
    check(ctx, campaign, action, { observacao })
    const acao = action === "return" ? "alteracao_devolver" : "alteracao_retirar"
    const result = await Campaign.updateOne(
        { _id: campaign._id, companyId: ctx.companyId, "alteracaoPendente.enviadaEm": campaign.alteracaoPendente!.enviadaEm },
        { $set: { alteracaoPendente: null }, $push: { aprovacao: historyItem(ctx, acao, action === "return" ? (observacao?.trim() ?? null) : null) }, _auditContext: createAuditContext(ctx.auth.authId) },
    )
    if (!result.modifiedCount) throw STALE()
    await audit(ctx, campaign, action === "return" ? "DEVOLVER" : "ATUALIZAR", { alteracao: action === "return" ? "devolvida" : "retirada", ...(action === "return" ? { observacao: observacao?.trim() } : {}) })
    await publish(ctx, campaign)
    return getCampaign(ctx, id)
}

/**
 * Novos responsáveis valem para os destinatários ainda pendentes (enviados e conversas atribuídas não
 * mudam): rateio manual entre os vendedores (por cliente) ou o vendedor do cliente.
 */
async function reassignPendingRecipients(ctx: CompanyContext, campaign: ICampaign): Promise<number> {
    const pending = (await CampaignRecipient.find({ companyId: ctx.companyId, campaignId: campaign._id, status: "pendente" }).select("_id clientId").sort({ _id: 1 }).lean()) as Array<{ _id: Types.ObjectId; clientId: Types.ObjectId }>
    if (!pending.length) return 0
    // Agente Atendente (ZC-90): os pendentes ficam sem responsável (o vendedor vem da passagem do agente).
    if (campaign.alocacao?.modo === "agente") {
        await CampaignRecipient.updateMany({ companyId: ctx.companyId, campaignId: campaign._id, status: "pendente" }, { $set: { responsavelId: null } })
        return pending.length
    }
    const manual = campaign.alocacao?.modo === "manual" ? (campaign.alocacao.vendedores ?? []).map(String) : []
    const clientOrder = [...new Set(pending.map((recipient) => String(recipient.clientId)))]
    const sellers = manual.length
        ? null
        : new Map(
              ((await Client.find({ companyId: ctx.companyId, _id: { $in: clientOrder.map((clientId) => new Types.ObjectId(clientId)) } }).select("_id vendedorId").lean()) as Array<{ _id: Types.ObjectId; vendedorId?: Types.ObjectId | null }>).map((client) => [
                  String(client._id),
                  client.vendedorId ?? null,
              ]),
          )
    const ownerOf = (clientId: string) => (manual.length ? new Types.ObjectId(manual[clientOrder.indexOf(clientId) % manual.length]) : (sellers!.get(clientId) ?? null))
    await CampaignRecipient.bulkWrite(
        pending.map((recipient) => ({ updateOne: { filter: { _id: recipient._id, companyId: ctx.companyId, status: "pendente" }, update: { $set: { responsavelId: ownerOf(String(recipient.clientId)) } } } })),
        { ordered: false },
    )
    return pending.length
}

/**
 * Aprovar a alteração: revalida, aplica os campos e grava o "O que mudou" no histórico. Pausada continua pausada.
 */
export async function approveChange(ctx: CompanyContext, id: string, extra: { justificativa?: string; versao?: string } = {}): Promise<CampaignDetailDto> {
    const campaign = await findCampaign(ctx, id)
    const result = check(ctx, campaign, "approve", { justificativa: extra.justificativa })
    const pending = campaign.alteracaoPendente!
    if (extra.versao && new Date(pending.enviadaEm).toISOString() !== extra.versao) throw STALE()
    const change = storedChange(campaign)
    if (!change) throw new DomainError(409, "A alteração não é mais válida: devolva-a e envie de novo.", "INVALID_CHANGE")
    const keys = await validateChange(ctx, campaign, change)
    const lines = await campaignChangeLines(ctx.companyId, campaign, change)

    const document = await toDocument(ctx, { nome: change.nome, objetivo: change.objetivo, regras: change.regras, metas: change.metas, oferta: change.oferta as CampaignChangeData["oferta"], offerId: change.offerId, alocacao: change.alocacao as CampaignChangeData["alocacao"] }, campaign)
    const $set: Record<string, unknown> = { ...document, "periodo.fim": change.periodo.fim, alteracaoPendente: null }
    const scheduleChanged = keys.some((key) => SCHEDULE_KEYS.includes(key))
    if (scheduleChanged) Object.assign($set, { "agenda.janela": change.agenda.janela, "agenda.porMinuto": change.agenda.porMinuto })
    const auto = result.ok && result.autoaprovacao === true
    const updated = (await Campaign.findOneAndUpdate(
        { _id: campaign._id, companyId: ctx.companyId, status: { $ne: "abortada" }, "alteracaoPendente.enviadaEm": pending.enviadaEm },
        { $set, $push: { aprovacao: historyItem(ctx, auto ? "alteracao_autoaprovar" : "alteracao_aprovar", auto ? (extra.justificativa?.trim() ?? null) : null, { diff: lines }) }, _auditContext: createAuditContext(ctx.auth.authId) },
        { returnDocument: "after" },
    ).lean()) as ICampaign | null
    if (!updated) throw STALE()
    // A alteração já foi aplicada: falha na reatribuição não desfaz a aprovação, fica no log e na auditoria.
    let reassigned = 0
    let reassignFailed = false
    if (keys.includes("alocacao.modo")) {
        try {
            reassigned = await reassignPendingRecipients(ctx, updated)
        } catch (error) {
            reassignFailed = true
            loggerFor({ companyId: ctx.companyId, service: "campaigns.changes" }).warn({ err: error, campaignId: String(campaign._id) }, "[campaigns] Não foi possível reatribuir os destinatários pendentes da alteração aprovada")
        }
    }
    await audit(ctx, campaign, "APROVAR", { alteracao: auto ? "autoaprovada" : "aprovada", campos: keys, ...(auto ? { justificativa: extra.justificativa?.trim() } : {}), ...(reassigned ? { destinatariosReatribuidos: reassigned } : {}), ...(reassignFailed ? { reatribuicaoFalhou: true } : {}) })
    await publish(ctx, updated)
    return getCampaign(ctx, id)
}
