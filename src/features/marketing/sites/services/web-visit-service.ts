import { Types, type ClientSession } from "mongoose"
import { encryptSecret } from "@/lib/crypto/secretBox"
import { SYSTEM_USER } from "@/lib/db/plugins/audit.plugin"
import type { ILead } from "@/lib/db/models/Lead"
import { MarketingConsent, type IMarketingConsent } from "@/lib/db/models/MarketingConsent"
import { MarketingEvidence } from "@/lib/db/models/MarketingEvidence"
import { MarketingInteraction, type IMarketingInteraction } from "@/lib/db/models/MarketingInteraction"
import { CONSENT_PURPOSES, type ConsentSource, type InteractionKind } from "../../constants"
import { loadConsents } from "../../services/consent-service"
import { isWebBlocked } from "../../utils/eligibility"
import { isExpired, newExpiry, type RetentionPolicy } from "../../utils/expiration"
import type { VisitInput } from "../schemas"
import { cleanValue, isAdvertisingVisit, toReference, visitClicks, visitSource, withoutSharedSignals } from "../utils/visits"
import { isSharingRevoked, lockManifestation, type WebAttribution } from "./web-consent"

/**
 * Visitas autorizadas do site na jornada (ZC-94/97): a mesma regra para o envio de formulário e para a referência do
 * WhatsApp. A visita é uma só por lead, qualquer que seja o caminho por onde chegou.
 */
export type OriginScope = { submissaoId: Types.ObjectId } | { referenciaId: Types.ObjectId }

interface AuthorizeInput {
    companyId: Types.ObjectId
    contactId: Types.ObjectId
    scope: OriginScope
    origin: WebAttribution
    /** Todas as manifestações que cobrem a origem; ausente = só a dela. */
    manifestacoes?: string[]
    fonte: ConsentSource
    evidenciaRef: string
}

/** Grava a autorização desta origem, se a manifestação ainda vale e o contato não recusou diretamente à empresa. */
export async function authorizeOrigin(input: AuthorizeInput, policy: RetentionPolicy, now: Date, session?: ClientSession): Promise<IMarketingConsent | null> {
    const { companyId, contactId, scope, origin, manifestacoes } = input
    const manifestadaEm = new Date(origin.manifestadaEm)
    const expiry = newExpiry(policy, "validadeAutorizacao", manifestadaEm)
    if (expiry.venceEm <= now) return null
    const existing = await loadConsents(String(companyId), contactId, undefined, session)
    if (isWebBlocked(existing.filter((item) => item.finalidade === "atribuicao"))) return null

    const proofs = manifestacoes ?? [origin.manifestacaoId]
    let sharingRevoked = false
    for (const manifestacaoId of proofs) {
        if (!(await lockManifestation(companyId, { manifestacaoId, manifestadaEm: origin.manifestadaEm }, policy, now, session))) return null
        if (origin.textos.compartilhamento && await isSharingRevoked(String(companyId), manifestacaoId, session)) sharingRevoked = true
    }

    for (const finalidade of CONSENT_PURPOSES) {
        const textoVersao = origin.textos[finalidade]
        if (!textoVersao || isWebBlocked(existing.filter((item) => item.finalidade === finalidade))) continue
        if (finalidade === "compartilhamento" && sharingRevoked) continue
        await MarketingConsent.updateOne(
            { companyId, ...scope, finalidade },
            {
                $setOnInsert: {
                    contactId,
                    manifestacaoId: origin.manifestacaoId,
                    ...(manifestacoes ? { manifestacoes } : {}),
                    estado: "autorizada",
                    fonte: input.fonte,
                    textoVersao,
                    evidenciaRef: input.evidenciaRef.slice(0, 300),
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
    return (await MarketingConsent.findOneAndUpdate({ companyId, ...scope, finalidade: "atribuicao", estado: "autorizada", conflitoEm: null }, { $inc: { usos: 1 } }, { returnDocument: "after", session }).lean()) as IMarketingConsent | null
}

/** O contato pode ter recusado o compartilhamento diretamente à empresa: vale o que foi registrado para esta origem. */
export async function permittedVisits(input: { companyId: Types.ObjectId; scope: OriginScope; sharing: boolean; visitas: readonly VisitInput[] }, session?: ClientSession): Promise<VisitInput[]> {
    const { companyId, scope, sharing, visitas } = input
    const shared = sharing && Boolean(await MarketingConsent.findOne({ companyId, ...scope, finalidade: "compartilhamento", estado: "autorizada", conflitoEm: null }, "_id", { session }).lean())
    return (shared ? [...visitas] : visitas.map(withoutSharedSignals)).filter(isAdvertisingVisit).sort((a, b) => Date.parse(a.em) - Date.parse(b.em))
}

interface VisitContext {
    companyId: Types.ObjectId
    contactId: Types.ObjectId | null
    lead: Pick<ILead, "_id" | "clientId">
    consent: IMarketingConsent
    site: { id: Types.ObjectId; nome: string }
    scope: OriginScope
    natureza: InteractionKind
    recebidaEm: Date
    /** Identificador do envio, só para a evidência. */
    identificador?: string
    /** Conversa do WhatsApp ligada pela referência. */
    conversa?: { messageId: Types.ObjectId; conversationId: Types.ObjectId; whatsappNumberId: Types.ObjectId; referenciaId: Types.ObjectId }
}

/** A mesma visita reapresentada no lead não conta de novo, nem volta se foi bloqueada; a referência só acrescenta o vínculo. */
export async function recordVisit(context: VisitContext, visit: VisitInput, policy: RetentionPolicy, now: Date, session?: ClientSession): Promise<boolean> {
    const { companyId, contactId, lead, consent, site, conversa } = context
    const em = new Date(visit.em)
    const expiry = newExpiry(policy, "retencaoJornada", em)
    if (isExpired(policy, "retencaoJornada", expiry, now)) return false
    const vinculo = conversa ? { referenciaId: conversa.referenciaId, messageId: conversa.messageId, consentId: consent._id, validaAte: consent.validaAte!, em: context.recebidaEm } : null
    const existing = (await MarketingInteraction.findOne({ companyId, "web.visitaId": visit.id, leadId: lead._id }, "bloqueadaEm vinculo", { session }).lean()) as Pick<IMarketingInteraction, "_id" | "bloqueadaEm" | "vinculo"> | null
    if (existing) {
        if (existing.bloqueadaEm) return false
        if (vinculo && !existing.vinculo) await MarketingInteraction.updateOne({ _id: existing._id, companyId, bloqueadaEm: null }, { $set: { vinculo } }, { session })
        return true
    }
    const _id = new Types.ObjectId()
    await MarketingInteraction.create(
        [
            {
                _id,
                companyId,
                chave: `web:${String(lead._id)}:${visit.id}`,
                leadId: lead._id,
                contactId,
                clientId: lead.clientId,
                ...(conversa ? { conversationId: conversa.conversationId, whatsappNumberId: conversa.whatsappNumberId, vinculo } : {}),
                canal: conversa ? "whatsapp_site" : "site",
                fonte: visitSource(visit),
                classificacao: "campanha_site",
                natureza: context.natureza,
                campanha: toReference(visit.utm.id, visit.utm.campaign),
                conjunto: toReference(visit.conjunto?.id, visit.conjunto?.nome),
                anuncio: toReference(visit.anuncio?.id, visit.anuncio?.nome),
                web: {
                    siteId: site.id,
                    siteNome: site.nome,
                    ...context.scope,
                    visitaId: visit.id,
                    origem: cleanValue(visit.utm.source),
                    meio: cleanValue(visit.utm.medium),
                    termo: cleanValue(visit.utm.term),
                    conteudo: cleanValue(visit.utm.content),
                    pagina: visit.pagina ?? null,
                },
                ocorridaEm: em,
                recebidaEm: context.recebidaEm,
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
        const dados = encryptSecret(JSON.stringify({ ...visitClicks(visit), ...(context.identificador ? { submissaoId: context.identificador } : {}) }))
        await MarketingEvidence.create([{ companyId, interactionId: _id, contactId, consentId: consent._id, dados, ocorridaEm: em, politicaVersao: evidence.versao, venceEm: evidence.venceEm }], { session })
    }
    return true
}
