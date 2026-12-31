import type { ClientSession, Types } from "mongoose"
import type { ILead } from "@/lib/db/models/Lead"
import { MarketingEvidence, type IMarketingEvidence } from "@/lib/db/models/MarketingEvidence"
import { MarketingInteraction, type IMarketingInteraction } from "@/lib/db/models/MarketingInteraction"
import type { IMarketingConversionEvidence } from "@/lib/db/models/MarketingConversionEvidence"
import { decryptSecret } from "@/lib/crypto/secretBox"
import { visibleInteractions } from "../../../services/journey-query"
import { RETENTION_TARGETS } from "../../../services/policy-service"
import { activeConditions, type RetentionPolicy } from "../../../utils/expiration"
import type { ClickState, ResolvedInteraction } from "./eligibility"

/**
 * Interação publicitária que a comprovação aponta (ZC-100), de aquisição ou posterior. Nunca escolhe entre várias nem
 * troca o clique por título, telefone ou id do anúncio.
 */
export interface ResolvedClick {
    interacao: ResolvedInteraction | null
    interactionId: string | null
    evidenceId: Types.ObjectId | null
    clique: ClickState
    /** Só no servidor, só para o envio. */
    ctwaClid: string | null
    /** Anúncio informado pela Meta junto do clique: serve só para conferir a conta anunciante. */
    anuncioId: string | null
}

const NOTHING: ResolvedClick = { interacao: null, interactionId: null, evidenceId: null, clique: { estado: "indisponivel" }, ctwaClid: null, anuncioId: null }

function readClick(evidence: IMarketingEvidence | null): Pick<ResolvedClick, "clique" | "ctwaClid" | "anuncioId"> {
    const unavailable = { clique: { estado: "indisponivel" as const }, ctwaClid: null, anuncioId: null }
    if (!evidence) return unavailable
    try {
        const data = JSON.parse(decryptSecret(evidence.dados)) as { ctwaClid?: string | null; sourceId?: string | null; wabaId?: string | null; phoneNumberId?: string | null }
        if (!data.ctwaClid) return { ...unavailable, clique: { estado: "sem_clique" } }
        const anuncioId = data.sourceId ?? null
        return { clique: { estado: "ok", wabaId: data.wabaId ?? null, phoneNumberId: data.phoneNumberId ?? null, anuncio: Boolean(anuncioId) }, ctwaClid: data.ctwaClid, anuncioId }
    } catch {
        return unavailable
    }
}

export async function resolveInteraction(
    proof: IMarketingConversionEvidence,
    lead: Pick<ILead, "_id" | "leadsAbsorvidos">,
    contactId: Types.ObjectId | null,
    numberId: Types.ObjectId | null,
    policy: RetentionPolicy,
    now: Date,
    session?: ClientSession,
): Promise<ResolvedClick> {
    if (!proof.interactionId) return NOTHING
    const { companyId } = proof
    const interaction = (await MarketingInteraction.findOne({ _id: proof.interactionId, companyId, $and: visibleInteractions(policy, now) }, null, { session }).lean()) as IMarketingInteraction | null
    if (!interaction) return NOTHING
    const evidence = (await MarketingEvidence.findOne({ companyId, interactionId: interaction._id, $and: activeConditions(policy, "retencaoEvidencias", RETENTION_TARGETS.retencaoEvidencias.paths, now) }, null, { session }).lean()) as IMarketingEvidence | null
    const leads = [lead._id, ...(lead.leadsAbsorvidos ?? [])].map(String)
    const same = (a: Types.ObjectId | null, b: Types.ObjectId | null) => Boolean(a && b && String(a) === String(b))
    const corresponde = leads.includes(String(interaction.leadId)) && same(interaction.contactId, contactId) && same(interaction.conversationId, proof.conversationId) && same(interaction.whatsappNumberId, numberId)
    return { interacao: { classificacao: interaction.classificacao, corresponde, ocorridaEm: interaction.ocorridaEm }, interactionId: String(interaction._id), evidenceId: evidence?._id ?? null, ...readClick(evidence) }
}
