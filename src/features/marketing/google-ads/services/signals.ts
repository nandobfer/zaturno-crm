import type { ClientSession, Types } from "mongoose"
import { decryptSecret } from "@/lib/crypto/secretBox"
import type { IMarketingConsent } from "@/lib/db/models/MarketingConsent"
import { MarketingEvidence, type IMarketingEvidence } from "@/lib/db/models/MarketingEvidence"
import { MarketingInteraction, type IMarketingInteraction } from "@/lib/db/models/MarketingInteraction"
import { MarketingSubmission } from "@/lib/db/models/MarketingSubmission"
import { CONSENT_PURPOSES } from "../../constants"
import { visibleInteractions } from "../../services/journey-query"
import { consentCovering } from "../../utils/eligibility"
import { activeConditions, type RetentionPolicy } from "../../utils/expiration"
import type { AuthorizedVisit, Clicks } from "../resolve"

const EVIDENCE_PATHS = { marco: "ocorridaEm", venceEm: "venceEm", versao: "politicaVersao" }

export interface VisitsInput {
    companyId: Types.ObjectId
    leadId: Types.ObjectId
    contactId: Types.ObjectId
    consents: readonly IMarketingConsent[]
    ocorridaEm: Date
}

export interface VisitWithConsents extends AuthorizedVisit {
    autorizacoes: IMarketingConsent[]
}

const clicksOf = (evidence: Pick<IMarketingEvidence, "dados"> | undefined): Clicks => {
    if (!evidence) return {}
    const { gclid, gbraid, wbraid } = JSON.parse(decryptSecret(evidence.dados)) as Clicks
    return { gclid, gbraid, wbraid }
}

/**
 * Visitas do lead a sites que podem ser compartilhadas. Cada uma exige as duas finalidades autorizadas pelo contato em
 * geral ou no próprio envio que a trouxe: a autorização dada em outro formulário do mesmo lead não libera este clique.
 */
export async function loadAuthorizedVisits({ companyId, leadId, contactId, consents, ocorridaEm }: VisitsInput, policy: RetentionPolicy, now: Date, session?: ClientSession): Promise<VisitWithConsents[]> {
    const interactions = (await MarketingInteraction.find({ companyId, leadId, contactId, canal: "site", ocorridaEm: { $lte: ocorridaEm }, $and: visibleInteractions(policy, now) }, null, { session }).lean()) as IMarketingInteraction[]
    const own = interactions.filter((item) => item.web)
    if (own.length === 0) return []
    const authorized = own.flatMap((item) => {
        const submission = new Set([String(item.web!.submissaoId)])
        const covering = CONSENT_PURPOSES.map((finalidade) => consentCovering(consents.filter((record) => record.finalidade === finalidade), policy, ocorridaEm, now, submission))
        return covering.every((record) => record !== null) ? [{ item, autorizacoes: covering as IMarketingConsent[] }] : []
    })
    if (authorized.length === 0) return []
    const [submissions, evidences] = [
        (await MarketingSubmission.find({ companyId, _id: { $in: authorized.map(({ item }) => item.web!.submissaoId) } }, "formId", { session }).lean()) as Array<{ _id: Types.ObjectId; formId: Types.ObjectId }>,
        (await MarketingEvidence.find({ companyId, interactionId: { $in: authorized.map(({ item }) => item._id) }, $and: activeConditions(policy, "retencaoEvidencias", EVIDENCE_PATHS, now) }, "interactionId dados", { session }).lean()) as Array<Pick<IMarketingEvidence, "interactionId" | "dados">>,
    ]
    const forms = new Map(submissions.map((item) => [String(item._id), String(item.formId)]))
    const evidenceOf = new Map(evidences.map((item) => [String(item.interactionId), item]))
    return authorized.map(({ item, autorizacoes }) => ({
        siteId: String(item.web!.siteId),
        formId: forms.get(String(item.web!.submissaoId)) ?? null,
        em: item.ocorridaEm,
        cliques: clicksOf(evidenceOf.get(String(item._id))),
        autorizacoes,
    }))
}
