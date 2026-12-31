import type { Types } from "mongoose"
import type { ILead } from "@/lib/db/models/Lead"
import { MarketingEvidence } from "@/lib/db/models/MarketingEvidence"
import { MarketingInteraction } from "@/lib/db/models/MarketingInteraction"
import { MarketingMetaReceipt, type IMarketingMetaReceipt } from "@/lib/db/models/MarketingMetaReceipt"
import { MarketingMetaForm } from "@/lib/db/models/MarketingMetaForm"
import { MarketingMetaPage } from "@/lib/db/models/MarketingMetaPage"
import { decryptSecret } from "@/lib/crypto/secretBox"
import { submissionKey } from "../../../meta-lead-ads/utils/identity"
import { visibleInteractions } from "../../../services/journey-query"
import { RETENTION_TARGETS } from "../../../services/policy-service"
import { activeConditions } from "../../../utils/expiration"
import type { Impediment } from "../../constants"
import type { DeliveryContext, DeliveryEvaluation } from "../../services/delivery-request"
import { validId, validTime } from "./payload"

export type Identity = { leadgenId: string; interactionId: Types.ObjectId; formId: string; geradaEm: Date; receipt: IMarketingMetaReceipt }
type Resolution = Identity | { reason: Impediment }
export async function resolveIdentity(
    lead: ILead,
    receiptId: Types.ObjectId | null,
    forms: string[],
    at: Date,
    initial: boolean,
    production: boolean,
    evaluation: DeliveryEvaluation,
    { session, policy, now }: DeliveryContext,
): Promise<Resolution> {
    const { companyId } = lead
    const leadId = { $in: [lead._id, ...(lead.leadsAbsorvidos ?? [])] }
    const { contactId } = evaluation.signals
    if (!receiptId) return { reason: "formulario_ambiguo" }
    const receipt = await MarketingMetaReceipt.findOne({ _id: receiptId, companyId, leadId, contactId, apagarEm: { $gt: now } }, null, { session }).lean<IMarketingMetaReceipt>()
    if (!receipt?.resolvidaEm || !contactId || (!initial && !receipt.criado)) return { reason: "formulario_ausente" }
    if (receipt.origemPendente) return { reason: "estagio_anterior" }
    if (receipt.estado !== "vinculado") return { reason: "formulario_ausente" }
    if (production && receipt.testeExterno) return { reason: "formulario_teste" }
    const { formId, pageId, submetidaEm } = receipt
    if (!initial) {
        const other = await MarketingMetaReceipt.exists({ companyId, leadId, _id: { $ne: receiptId }, resolvidaEm: { $ne: null, $lte: at }, apagarEm: { $gt: now } }).session(
            session ?? null,
        )
        if (other) return { reason: "formulario_ambiguo" }
        if (evaluation.signals.interacao && evaluation.signals.interacao.chave !== `meta-lead:${receiptId}`) return { reason: "formulario_ausente" }
    }
    const form = await MarketingMetaForm.findOne({ companyId, _id: { $in: forms }, formId, pageId, ativo: true }, "_id", { session }).lean()
    if (!form || !(await MarketingMetaPage.exists({ companyId, pageId, estado: "operacional" }).session(session ?? null))) return { reason: "formulario_configuracao" }
    const interaction = await MarketingInteraction.findOne(
        {
            companyId,
            leadId,
            contactId,
            chave: `meta-lead:${receiptId}`,
            canal: "formulario_meta",
            fonte: "meta",
            classificacao: "formulario_meta",
            "formulario.id": String(form._id),
            ocorridaEm: submetidaEm,
            $and: visibleInteractions(policy, now),
        },
        null,
        { session },
    ).lean()
    // mergeJourney move a aquisição para o sobrevivente como posterior. O recebimento conserva o lead original.
    const absorbed = receipt.criado && lead.leadsAbsorvidos?.some(id => String(id) === String(receipt.leadId))
        && String(interaction?.leadId) === String(lead._id)
    if (
        !interaction ||
        (!initial && interaction.natureza !== "aquisicao" && !absorbed) ||
        !evaluation.autorizacoes.some((a) => a.finalidade === "atribuicao" && String(a._id) === String(interaction.consentId))
    )
        return { reason: "formulario_ausente" }
    const evidence = await MarketingEvidence.findOne(
        {
            companyId,
            contactId,
            interactionId: interaction._id,
            consentId: interaction.consentId,
            $and: activeConditions(policy, "retencaoEvidencias", RETENTION_TARGETS.retencaoEvidencias.paths, now),
        },
        null,
        { session },
    ).lean()
    if (!evidence) return { reason: "formulario_ausente" }
    try {
        const data = JSON.parse(decryptSecret(evidence.dados)) as { leadgenId: unknown; formId: string; pageId: string; geradaEm?: string | null }
        const { leadgenId } = data
        if (!validId(leadgenId) || data.formId !== formId || data.pageId !== pageId || receipt.chave !== submissionKey({ companyId: String(companyId), formId, pageId, leadgenId }))
            return { reason: "formulario_invalido" }
        if (!data.geradaEm || Date.parse(data.geradaEm) !== submetidaEm.getTime() || !validTime(submetidaEm, at, now)) return { reason: "formulario_data" }
        return { leadgenId, interactionId: interaction._id, formId, geradaEm: submetidaEm, receipt }
    } catch {
        return { reason: "formulario_invalido" }
    }
}
