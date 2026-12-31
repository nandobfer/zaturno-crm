import type { ClientSession } from "mongoose"
import { inTransaction } from "@/lib/db/transaction"
import { decryptSecret, encryptSecret } from "@/lib/crypto/secretBox"
import { Lead, type ILead } from "@/lib/db/models/Lead"
import { MarketingConsent, type IMarketingConsent } from "@/lib/db/models/MarketingConsent"
import { MarketingSite } from "@/lib/db/models/MarketingSite"
import { MarketingWebConversionEvidence } from "@/lib/db/models/MarketingWebConversionEvidence"
import { MarketingSubmission, type IMarketingSubmission } from "@/lib/db/models/MarketingSubmission"
import { leadOrSurvivor } from "@/features/funnel/utils/absorbed-lead"
import { protectSignals } from "../../conversions/destinations/meta-web/signals"
import type { OriginClass } from "../../constants"
import { setPlainAcquisition } from "../../services/attribution-service"
import { publishLeadOrigin } from "../../services/events"
import { refreshLeadOrigin } from "../../services/journey-query"
import { getRetentionPolicy } from "../../services/policy-service"
import { isCollectionEnabled, loadMarketingSettings } from "../../services/settings-service"
import { isExpired, newExpiry, type RetentionPolicy } from "../../utils/expiration"
import type { WebAttribution } from "./web-consent"
import { authorizeOrigin, permittedVisits, recordVisit } from "./web-visit-service"

/**
 * Liga as visitas autorizadas do envio à oportunidade (ZC-94), na jornada da E01. Tudo é relido e gravado numa transação
 * que escreve no próprio envio e na manifestação, os mesmos registros que a revogação e a eliminação mudam: quem conclui
 * depois vê o outro, então dado eliminado nunca volta numa retomada.
 */
export async function associateWebOrigin(submission: IMarketingSubmission, now = new Date()): Promise<OriginClass> {
    const companyId = String(submission.companyId)
    const lead = await loadLead(submission)
    const plain = async (classificacao: OriginClass) => {
        if (createdBy(lead, submission) && (await setPlainAcquisition(lead.companyId, lead._id, classificacao, submission.recebidaEm))) await publishLeadOrigin(lead)
        return classificacao
    }
    if (submission.atribuicao.estado === "descartada") return plain("desconhecida")
    if (submission.atribuicao.estado !== "pendente") return submission.atribuicao.estado === "feita" ? "campanha_site" : plain("desconhecida")
    if (!(await isCollectionEnabled(companyId))) {
        await MarketingSubmission.updateOne({ _id: submission._id, companyId: submission.companyId, "atribuicao.estado": "pendente" }, { $set: { "atribuicao.estado": "descartada", "atribuicao.dados": null } })
        return plain("restrita")
    }
    const policy = await getRetentionPolicy()
    const site = (await MarketingSite.findOne({ _id: submission.siteId, companyId: submission.companyId }).select("nome").lean()) as { nome: string } | null
    const sharing = (await loadMarketingSettings(companyId)).finalidades.includes("compartilhamento")
    const result = await inTransaction((session) => record(submission, site?.nome ?? "Site removido", sharing, policy, now, session))
    if (result.classe !== "campanha_site") return plain(result.classe)
    if (result.changed) await publishLeadOrigin(result.changed)
    return result.classe
}

async function loadLead(submission: IMarketingSubmission, session?: ClientSession): Promise<ILead> {
    const lead = submission.leadId ? ((await Lead.findOne({ ...leadOrSurvivor(submission.leadId), companyId: submission.companyId }, null, { session }).lean()) as ILead | null) : null
    if (!lead) throw new Error("Lead do envio não encontrado para associar a origem")
    return lead
}

const createdBy = (lead: Pick<ILead, "submissaoOrigemId">, submission: Pick<IMarketingSubmission, "_id">) => String(lead.submissaoOrigemId ?? "") === String(submission._id)

interface Recorded {
    classe: OriginClass
    changed: ILead | null
}

async function record(input: IMarketingSubmission, siteNome: string, sharing: boolean, policy: RetentionPolicy, now: Date, session?: ClientSession): Promise<Recorded> {
    const { companyId } = input
    const submission = (await MarketingSubmission.findOneAndUpdate(
        { _id: input._id, companyId, "atribuicao.estado": "pendente" },
        { $set: { "atribuicao.estado": "feita", "atribuicao.dados": null } },
        { returnDocument: "before", session },
    ).lean()) as IMarketingSubmission | null
    if (!submission?.atribuicao.dados || !submission.contactId) return { classe: "desconhecida", changed: null }
    const origin = JSON.parse(decryptSecret(submission.atribuicao.dados)) as WebAttribution
    const lead = await loadLead(submission, session)
    const { contactId } = submission
    const scope = { submissaoId: submission._id }
    const consent = await authorizeOrigin({ companyId, contactId, scope, origin, fonte: "formulario", evidenciaRef: `Formulário do site ${siteNome}: ${origin.referencia}` }, policy, now, session)
    if (!consent?.validaAte) return { classe: "restrita", changed: null }

    if (sharing) await recordSignals(submission, origin, policy, now, session)

    // Toda visita anterior ao envio que criou o lead faz parte da aquisição; a primeira é a que o resumo mostra.
    const natureza = createdBy(lead, submission) ? "aquisicao" : "posterior"
    const context = { companyId, contactId, lead, consent, site: { id: submission.siteId, nome: siteNome }, scope, natureza, recebidaEm: submission.recebidaEm, identificador: submission.identificador } as const
    let recorded = 0
    for (const visit of await permittedVisits({ companyId, scope, sharing, visitas: origin.visitas }, session)) if (await recordVisit(context, visit, policy, now, session)) recorded++
    if (recorded === 0) return { classe: "desconhecida", changed: null }
    return { classe: "campanha_site", changed: await refreshLeadOrigin(String(companyId), lead._id, { session, now, policy }) }
}

/** Sinais da conversão no site (ZC-99). Não dependem de clique: valem mesmo sem visita publicitária. */
async function recordSignals(submission: IMarketingSubmission, { sinais, email = null }: WebAttribution, policy: RetentionPolicy, now: Date, session?: ClientSession): Promise<void> {
    if (!sinais) return
    const { companyId } = submission
    const ocorridaEm = submission.ocorridaEm ?? submission.recebidaEm
    const expiry = newExpiry(policy, "retencaoEvidencias", ocorridaEm)
    if (isExpired(policy, "retencaoEvidencias", expiry, now)) return
    const site = (await MarketingSite.findOne({ _id: submission.siteId, companyId }, "origens", { session }).lean()) as { origens: string[] } | null
    // Escreve na autorização de compartilhamento: uma revogação simultânea disputa com esta gravação.
    const consent = (await MarketingConsent.findOneAndUpdate({ companyId, submissaoId: submission._id, finalidade: "compartilhamento", estado: "autorizada", conflitoEm: null }, { $inc: { usos: 1 } }, { returnDocument: "after", session }).lean()) as IMarketingConsent | null
    if (!consent) return
    const dados = encryptSecret(JSON.stringify({ ...protectSignals(sinais, site?.origens ?? []), email }))
    await MarketingWebConversionEvidence.updateOne(
        { companyId, submissaoId: submission._id },
        { $setOnInsert: { siteId: submission.siteId, contactId: submission.contactId!, consentId: consent._id, dados, ocorridaEm, politicaVersao: expiry.versao, venceEm: expiry.venceEm } },
        { upsert: true, session },
    )
}
