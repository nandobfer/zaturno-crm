import type { ClientSession } from "mongoose"
import { Contact } from "@/lib/db/models/Contact"
import { Lead, type ILead } from "@/lib/db/models/Lead"
import { MarketingConsent } from "@/lib/db/models/MarketingConsent"
import { MarketingEvidence } from "@/lib/db/models/MarketingEvidence"
import { MarketingInteraction, type IMarketingInteraction } from "@/lib/db/models/MarketingInteraction"
import type { IMarketingMetaForm } from "@/lib/db/models/MarketingMetaForm"
import { MarketingMetaReceipt, type IMarketingMetaReceipt } from "@/lib/db/models/MarketingMetaReceipt"
import { encryptSecret } from "@/lib/crypto/secretBox"
import { inTransaction } from "@/lib/db/transaction"
import { leadOrSurvivor } from "@/features/funnel/utils/absorbed-lead"
import { setPlainAcquisition } from "../../services/attribution-service"
import { loadConsents, lockContactConsents } from "../../services/consent-service"
import { refreshLeadOrigin } from "../../services/journey-query"
import { getRetentionPolicy } from "../../services/policy-service"
import { loadMarketingSettings, marketingPlanAvailability } from "../../services/settings-service"
import { consentCovering } from "../../utils/eligibility"
import { isExpired, newExpiry, type RetentionPolicy } from "../../utils/expiration"
import type { ConsentPurpose } from "../../constants"
import { LEAD_ADS_ACTOR } from "../constants"
import type { MetaSubmission } from "../graph/api"
import { structureChanges } from "../utils/mapping"
import { recoverableReceipts } from "../utils/retention"
import { registerReuse } from "../../conversions/destinations/meta-conversion-leads/reuse"
import { LostReceiptError } from "./commercial"

/**
 * Origem publicitária da submissão (ZC-96, 3.10 e 3.11), depois da oportunidade e sem nunca desfazê-la. Roda numa
 * transação que encerra a pendência do recebimento: a eliminação e a revogação disputam os mesmos registros.
 */
const PLATFORMS: Record<string, string> = { fb: "Facebook", facebook: "Facebook", ig: "Instagram", instagram: "Instagram" }

interface OriginInput {
    receipt: IMarketingMetaReceipt
    form: IMarketingMetaForm
    paginaNome: string
    leadgenId: string
    submission: MetaSubmission
    /** Ainda há ficha a completar: o id da submissão continua guardado, cifrado, até o prazo. */
    manterId: boolean
}

/** Há caixa marcada pela pessoa ligada a uma finalidade: a prova exige o texto do formulário confirmado agora na Meta. */
export const claimsProof = (config: IMarketingMetaForm["configuracao"], submission: Pick<MetaSubmission, "autorizacoes">): boolean =>
    Boolean(config?.autorizacoes.some(({ aviso }) => submission.autorizacoes.some((item) => item.aviso === aviso && item.marcada)))

/** Só a caixa marcada pela pessoa, com o texto conferido, prova a manifestação; a hora é a da submissão. */
async function registerProof({ receipt, form, submission }: OriginInput, enabled: readonly ConsentPurpose[], policy: RetentionPolicy, now: Date, session?: ClientSession): Promise<void> {
    const config = form.configuracao
    if (!config || !receipt.contactId || structureChanges(form, { campos: [], autorizacoes: config.autorizacoes }).length > 0) return
    const em = receipt.submetidaEm
    const expiry = newExpiry(policy, "validadeAutorizacao", em)
    if (expiry.venceEm <= now) return
    if (await Contact.exists({ _id: receipt.contactId, companyId: receipt.companyId, marketingEliminadoEm: { $gte: em } }).session(session ?? null)) return
    for (const { aviso, finalidade, textoVersao } of config.autorizacoes) {
        if (!enabled.includes(finalidade) || !submission.autorizacoes.some((item) => item.aviso === aviso && item.marcada)) continue
        // Recusa, revogação ou eliminação posterior à submissão prevalece sobre ela.
        const history = await loadConsents(String(receipt.companyId), receipt.contactId, finalidade, session)
        if (history.some((item) => item.conflitoEm || (item.estado !== "autorizada" && item.estado !== "expirada" && (item.encerramento?.em ?? item.manifestadaEm) >= em))) continue
        await MarketingConsent.create(
            [
                {
                    companyId: receipt.companyId,
                    contactId: receipt.contactId,
                    finalidade,
                    estado: "autorizada",
                    fonte: "formulario",
                    textoVersao,
                    evidenciaRef: `Formulário da Meta "${form.nome}", configuração ${config.versao}, caixa ${aviso}`.slice(0, 300),
                    manifestadaEm: em,
                    registradaEm: now,
                    registradaPor: LEAD_ADS_ACTOR.id,
                    politicaVersao: expiry.versao,
                    validaAte: expiry.venceEm,
                    encerramento: null,
                },
            ],
            { session },
        )
    }
}

export async function associateSubmission(input: OriginInput, now = new Date()): Promise<void> {
    const { receipt, form, submission } = input
    const { companyId } = receipt
    const settings = await loadMarketingSettings(String(companyId))
    const enabled = settings.ativo && (await marketingPlanAvailability(String(companyId), now)).available ? settings.finalidades : []
    const policy = await getRetentionPolicy()
    const result = await inTransaction(async (session): Promise<{ lead: ILead | null; restrita: boolean }> => {
        const none = { lead: null, restrita: false }
        const closed = await MarketingMetaReceipt.findOneAndUpdate(
            { _id: receipt._id, companyId, token: receipt.token, origemPendente: true, ...recoverableReceipts(policy, now) },
            { $set: { origemPendente: false, ...(input.manterId ? {} : { leadgenId: null }) } },
            { session },
        ).lean()
        // Eliminado, assumido por outro ou com o prazo encerrado durante a consulta: nada é registrado.
        if (!closed) throw new LostReceiptError()
        if (enabled.length === 0) return none
        const current = { ...receipt, contactId: (closed as IMarketingMetaReceipt).contactId }
        // Uma recusa ou revogação ao mesmo tempo disputa o contato: quem perde refaz e enxerga a outra.
        if (current.contactId) await lockContactConsents(String(companyId), current.contactId, session)
        await registerProof({ ...input, receipt: current }, enabled, policy, now, session)
        if (!enabled.includes("atribuicao")) return none

        const lead = (await Lead.findOne({ ...leadOrSurvivor(receipt.leadId!), companyId }, null, { session }).lean()) as ILead | null
        if (!lead) return none
        if (!receipt.criado && receipt.resolvidaEm) await registerReuse(lead, receipt._id, receipt.resolvidaEm, form, { policy, now, session })
        const own = receipt.criado && String(lead._id) === String(receipt.leadId)
        const restricted = { lead, restrita: own }
        const { contactId, submetidaEm: em } = current
        const consent = contactId ? consentCovering(await loadConsents(String(companyId), contactId, "atribuicao", session), policy, em, now) : null
        const expiry = newExpiry(policy, "retencaoJornada", em)
        if (!consent?.validaAte || isExpired(policy, "retencaoJornada", expiry, now)) return restricted
        const locked = await MarketingConsent.updateOne({ _id: consent._id, companyId, contactId, estado: "autorizada", conflitoEm: null }, { $inc: { usos: 1 } }, { session })
        if (locked.matchedCount === 0) return restricted

        const chave = `meta-lead:${String(receipt._id)}`
        const interaction = (await MarketingInteraction.findOneAndUpdate(
            { companyId, chave },
            {
                $setOnInsert: {
                    companyId,
                    chave,
                    leadId: lead._id,
                    clientId: lead.clientId,
                    contactId,
                    conversationId: null,
                    whatsappNumberId: null,
                    messageId: null,
                    canal: "formulario_meta",
                    fonte: "meta",
                    classificacao: "formulario_meta",
                    natureza: own ? "aquisicao" : "posterior",
                    titulo: form.nome,
                    formulario: { id: String(form._id), nome: form.nome },
                    pagina: input.paginaNome,
                    plataforma: PLATFORMS[submission.plataforma?.toLowerCase() ?? ""] ?? null,
                    campanha: submission.campanha,
                    conjunto: submission.conjunto,
                    anuncio: submission.anuncio,
                    ocorridaEm: em,
                    recebidaEm: receipt.recebidaEm,
                    processadaEm: now,
                    politicaVersao: expiry.versao,
                    venceEm: expiry.venceEm,
                    consentId: consent._id,
                    autorizacao: { manifestadaEm: consent.manifestadaEm, validaAte: consent.validaAte, politicaVersao: consent.politicaVersao },
                    bloqueadaEm: null,
                },
            },
            { upsert: true, returnDocument: "after", session },
        ).lean()) as IMarketingInteraction
        const evidence = newExpiry(policy, "retencaoEvidencias", em)
        if (!isExpired(policy, "retencaoEvidencias", evidence, now)) {
            // A identidade original da submissão segue daqui em diante com a evidência, para a E10.
            const dados = encryptSecret(JSON.stringify({ leadgenId: input.leadgenId, geradaEm: submission.criadaEm?.toISOString() ?? null, pageId: receipt.pageId, formId: receipt.formId }))
            await MarketingEvidence.updateOne(
                { companyId, interactionId: interaction._id },
                { $set: { contactId }, $setOnInsert: { companyId, interactionId: interaction._id, consentId: consent._id, dados, ocorridaEm: em, politicaVersao: evidence.versao, venceEm: evidence.venceEm } },
                { upsert: true, session },
            )
        }
        return { lead: await refreshLeadOrigin(String(companyId), lead._id, { session, now, policy }), restrita: false }
    })
    // Quem processa publica o recebimento só para quem alcança a oportunidade; aqui nada sai nos canais gerais.
    if (result.lead && result.restrita) await setPlainAcquisition(companyId, result.lead._id, "restrita", receipt.submetidaEm)
}
