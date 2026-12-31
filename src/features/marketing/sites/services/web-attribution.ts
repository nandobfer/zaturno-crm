import { Types, type ClientSession } from "mongoose"
import { inTransaction } from "@/lib/db/transaction"
import { SYSTEM_USER } from "@/lib/db/plugins/audit.plugin"
import { decryptSecret, encryptSecret } from "@/lib/crypto/secretBox"
import { Lead, type ILead } from "@/lib/db/models/Lead"
import { MarketingConsent, type IMarketingConsent } from "@/lib/db/models/MarketingConsent"
import { MarketingEvidence } from "@/lib/db/models/MarketingEvidence"
import { MarketingInteraction, type IMarketingInteraction } from "@/lib/db/models/MarketingInteraction"
import { MarketingSite } from "@/lib/db/models/MarketingSite"
import { MarketingWebConversionEvidence } from "@/lib/db/models/MarketingWebConversionEvidence"
import { MarketingSubmission, type IMarketingSubmission } from "@/lib/db/models/MarketingSubmission"
import { leadOrSurvivor } from "@/features/funnel/utils/absorbed-lead"
import { protectSignals } from "../../conversions/destinations/meta-web/signals"
import { CONSENT_PURPOSES, type OriginClass } from "../../constants"
import { setPlainAcquisition } from "../../services/attribution-service"
import { loadConsents } from "../../services/consent-service"
import { publishLeadOrigin } from "../../services/events"
import { refreshLeadOrigin } from "../../services/journey-query"
import { getRetentionPolicy } from "../../services/policy-service"
import { isCollectionEnabled, loadMarketingSettings } from "../../services/settings-service"
import { isWebBlocked } from "../../utils/eligibility"
import { isExpired, newExpiry, type RetentionPolicy } from "../../utils/expiration"
import type { VisitInput } from "../schemas"
import { cleanValue, isAdvertisingVisit, toReference, visitClicks, visitSource, withoutSharedSignals } from "../utils/visits"
import { isSharingRevoked, lockManifestation, type WebAttribution } from "./web-consent"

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
    const consent = await authorize(submission, submission.contactId, origin, siteNome, policy, now, session)
    if (!consent?.validaAte) return { classe: "restrita", changed: null }

    // O contato pode ter recusado o compartilhamento diretamente à empresa: vale o que foi registrado para este envio.
    const shared = sharing && Boolean(await MarketingConsent.findOne({ companyId, submissaoId: submission._id, finalidade: "compartilhamento", estado: "autorizada", conflitoEm: null }, "_id", { session }).lean())
    if (shared) await recordSignals(submission, origin, policy, now, session)
    const visits = (shared ? origin.visitas : origin.visitas.map(withoutSharedSignals)).filter(isAdvertisingVisit).sort((a, b) => Date.parse(a.em) - Date.parse(b.em))
    let recorded = 0
    for (const visit of visits) if (await recordVisit({ submission, lead, consent, siteNome, visit, policy, now }, session)) recorded++
    if (recorded === 0) return { classe: "desconhecida", changed: null }
    return { classe: "campanha_site", changed: await refreshLeadOrigin(String(companyId), lead._id, { session, now, policy }) }
}

/** Grava a autorização deste envio, se a manifestação ainda vale e o contato não recusou diretamente à empresa. */
async function authorize(submission: IMarketingSubmission, contactId: Types.ObjectId, origin: WebAttribution, siteNome: string, policy: RetentionPolicy, now: Date, session?: ClientSession): Promise<IMarketingConsent | null> {
    const { companyId } = submission
    const manifestadaEm = new Date(origin.manifestadaEm)
    const expiry = newExpiry(policy, "validadeAutorizacao", manifestadaEm)
    if (expiry.venceEm <= now) return null
    const existing = await loadConsents(String(companyId), contactId, undefined, session)
    if (isWebBlocked(existing.filter((item) => item.finalidade === "atribuicao"))) return null

    if (!(await lockManifestation(companyId, origin, policy, now, session))) return null
    const semCompartilhar = await isSharingRevoked(String(companyId), origin.manifestacaoId, session)

    for (const finalidade of CONSENT_PURPOSES) {
        const textoVersao = origin.textos[finalidade]
        if (!textoVersao || isWebBlocked(existing.filter((item) => item.finalidade === finalidade))) continue
        if (finalidade === "compartilhamento" && semCompartilhar) continue
        await MarketingConsent.updateOne(
            { companyId, submissaoId: submission._id, finalidade },
            {
                $setOnInsert: {
                    contactId,
                    manifestacaoId: origin.manifestacaoId,
                    estado: "autorizada",
                    fonte: "formulario",
                    textoVersao,
                    evidenciaRef: `Formulário do site ${siteNome}: ${origin.referencia}`.slice(0, 300),
                    manifestadaEm,
                    registradaEm: now,
                    registradaPor: SYSTEM_USER,
                    politicaVersao: expiry.versao,
                    validaAte: expiry.venceEm,
                    encerramento: null,
                    herdada: false,
                    conflitoEm: null,
                    usos: 0,
                },
            },
            { upsert: true, session },
        )
    }
    const consent = (await MarketingConsent.findOneAndUpdate({ companyId, submissaoId: submission._id, finalidade: "atribuicao", estado: "autorizada", conflitoEm: null }, { $inc: { usos: 1 } }, { returnDocument: "after", session }).lean()) as IMarketingConsent | null
    return consent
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

interface VisitContext {
    submission: IMarketingSubmission
    lead: ILead
    consent: IMarketingConsent
    siteNome: string
    visit: VisitInput
    policy: RetentionPolicy
    now: Date
}

/** A mesma visita reapresentada no lead não conta de novo, nem volta se foi bloqueada. */
async function recordVisit({ submission, lead, consent, siteNome, visit, policy, now }: VisitContext, session?: ClientSession): Promise<boolean> {
    const { companyId } = submission
    const em = new Date(visit.em)
    const expiry = newExpiry(policy, "retencaoJornada", em)
    if (isExpired(policy, "retencaoJornada", expiry, now)) return false
    const existing = (await MarketingInteraction.findOne({ companyId, "web.visitaId": visit.id, leadId: lead._id }, "bloqueadaEm", { session }).lean()) as Pick<IMarketingInteraction, "bloqueadaEm"> | null
    if (existing) return !existing.bloqueadaEm
    const _id = new Types.ObjectId()
    await MarketingInteraction.create(
        [
            {
                _id,
                companyId,
                chave: `web:${String(lead._id)}:${visit.id}`,
                leadId: lead._id,
                contactId: submission.contactId,
                clientId: lead.clientId,
                canal: "site",
                fonte: visitSource(visit),
                classificacao: "campanha_site",
                // Toda visita anterior ao envio que criou o lead faz parte da aquisição; a primeira é a que o resumo mostra.
                natureza: createdBy(lead, submission) ? "aquisicao" : "posterior",
                campanha: toReference(visit.utm.id, visit.utm.campaign),
                conjunto: toReference(visit.conjunto?.id, visit.conjunto?.nome),
                anuncio: toReference(visit.anuncio?.id, visit.anuncio?.nome),
                web: {
                    siteId: submission.siteId,
                    siteNome,
                    submissaoId: submission._id,
                    visitaId: visit.id,
                    origem: cleanValue(visit.utm.source),
                    meio: cleanValue(visit.utm.medium),
                    termo: cleanValue(visit.utm.term),
                    conteudo: cleanValue(visit.utm.content),
                    pagina: visit.pagina ?? null,
                },
                ocorridaEm: em,
                recebidaEm: submission.recebidaEm,
                processadaEm: now,
                politicaVersao: expiry.versao,
                venceEm: expiry.venceEm,
                consentId: consent._id,
                autorizacao: { manifestadaEm: consent.manifestadaEm, validaAte: consent.validaAte!, politicaVersao: consent.politicaVersao },
            },
        ],
        { session },
    )
    const evidence = newExpiry(policy, "retencaoEvidencias", em)
    if (!isExpired(policy, "retencaoEvidencias", evidence, now)) {
        const dados = encryptSecret(JSON.stringify({ ...visitClicks(visit), submissaoId: submission.identificador }))
        await MarketingEvidence.create([{ companyId, interactionId: _id, contactId: submission.contactId, consentId: consent._id, dados, ocorridaEm: em, politicaVersao: evidence.versao, venceEm: evidence.venceEm }], { session })
    }
    return true
}
