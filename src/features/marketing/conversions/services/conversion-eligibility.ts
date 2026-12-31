import type { ClientSession, Types } from "mongoose"
import { Conversation } from "@/lib/db/models/Conversation"
import type { ILead } from "@/lib/db/models/Lead"
import type { IMarketingConsent } from "@/lib/db/models/MarketingConsent"
import type { IConversionAuthorization } from "@/lib/db/models/MarketingConversion"
import { MarketingInteraction, type IMarketingInteraction } from "@/lib/db/models/MarketingInteraction"
import { MarketingMetaReceipt } from "@/lib/db/models/MarketingMetaReceipt"
import { MarketingSubmission } from "@/lib/db/models/MarketingSubmission"
import { Message } from "@/lib/db/models/Message"
import { CONSENT_PURPOSES, type ConsentPurpose } from "../../constants"
import { loadConsents } from "../../services/consent-service"
import { visibleInteractions } from "../../services/journey-query"
import { consentCovering, consentOfSubmission, currentConsent } from "../../utils/eligibility"
import type { RetentionPolicy } from "../../utils/expiration"
import type { Impediment } from "../constants"
import { recognizes, type MarketingAvailability } from "./availability"

/** Elegibilidade de uma ocorrência (ZC-95): plano, Marketing, evento, contato e as duas finalidades, sempre separadas. */

const MISSING: Record<ConsentPurpose, { disabled: Impediment; absent: Impediment }> = {
    atribuicao: { disabled: "atribuicao_desabilitada", absent: "atribuicao_ausente" },
    compartilhamento: { disabled: "compartilhamento_desabilitado", absent: "compartilhamento_ausente" },
}

export interface EligibilityInput {
    availability: MarketingAvailability
    eventoAtivo: boolean
    contactId: Types.ObjectId | null
    consents: readonly IMarketingConsent[]
    /** Envios de formulário e referências do lead (ZC-94/97): a autorização dada neles vale para ele. */
    submissoes: ReadonlySet<string>
    /** O fato é um envio de formulário: só a autorização dada nele vale. */
    submissaoId?: string | null
    policy: RetentionPolicy
    ocorridaEm: Date
    now: Date
}

export interface Eligibility {
    impedimentos: Impediment[]
    /** Autorizações que cobrem o fato: a de atribuição é o que permite guardar o contato e a origem. */
    autorizacoes: IMarketingConsent[]
}

export function assessEligibility({ availability, eventoAtivo, contactId, consents, submissoes, submissaoId, policy, ocorridaEm, now }: EligibilityInput): Eligibility {
    const impedimentos: Impediment[] = []
    // Religar o Marketing não recupera o que aconteceu antes.
    const indisponivel = availability.impedimento ?? (recognizes(availability, ocorridaEm) ? null : "marketing_desligado")
    if (indisponivel) impedimentos.push(indisponivel)
    if (!eventoAtivo) impedimentos.push("evento_desativado")
    if (!contactId) return { impedimentos: [...impedimentos, "contato_nao_identificado"], autorizacoes: [] }
    // Sem o Marketing em funcionamento não há finalidade a exercer: nada do contato é usado.
    if (indisponivel) return { impedimentos, autorizacoes: [] }
    const autorizacoes: IMarketingConsent[] = []
    for (const finalidade of CONSENT_PURPOSES) {
        const records = consents.filter((record) => record.finalidade === finalidade)
        const covering = submissaoId ? consentOfSubmission(records, policy, ocorridaEm, now, submissaoId) : consentCovering(records, policy, ocorridaEm, now, submissoes)
        if (!availability.finalidades.includes(finalidade)) impedimentos.push(MISSING[finalidade].disabled)
        else if (covering) autorizacoes.push(covering)
        else impedimentos.push(currentConsent(records, policy, now).conflito ? "autorizacao_em_conflito" : MISSING[finalidade].absent)
    }
    return { impedimentos: [...new Set(impedimentos)], autorizacoes }
}

export const toAuthorization = (record: IMarketingConsent): IConversionAuthorization => ({
    finalidade: record.finalidade,
    consentId: record._id,
    manifestadaEm: record.manifestadaEm,
    validaAte: record.validaAte!,
    politicaVersao: record.politicaVersao,
})

const isFormOriginPending = async ({ companyId, submissaoOrigemId }: Pick<ILead, "companyId" | "submissaoOrigemId">, session?: ClientSession) =>
    Boolean(submissaoOrigemId && (await MarketingSubmission.findOne({ _id: submissaoOrigemId, companyId, estado: "processando", "atribuicao.estado": "pendente" }, "_id", { session }).lean()))

export interface LeadSignals {
    /** Contato comprovado da oportunidade; `null` = nenhum ou mais de um possível. */
    contactId: Types.ObjectId | null
    consents: IMarketingConsent[]
    submissoes: ReadonlySet<string>
    /** Aquisição ainda disponível. */
    interacao: IMarketingInteraction | null
    /** A origem ainda está sendo associada (E01): diferente de não ter origem. */
    origemPendente: boolean
}

export async function loadLeadSignals(lead: Pick<ILead, "_id" | "companyId" | "contactId" | "mensagemOrigemId" | "submissaoOrigemId" | "submissoesAbsorvidas">, policy: RetentionPolicy, now: Date, session?: ClientSession): Promise<LeadSignals> {
    const { companyId } = lead
    const message = lead.mensagemOrigemId
        ? ((await Message.findOne({ _id: lead.mensagemOrigemId, companyId }, "conversationId marketing.estado", { session }).lean()) as { conversationId: Types.ObjectId; marketing?: { estado: string } | null } | null)
        : null
    const conversation = message ? ((await Conversation.findOne({ _id: message.conversationId, companyId }, "contactId", { session }).lean()) as { contactId: Types.ObjectId } | null) : null
    const interacao = (await MarketingInteraction.findOne({ companyId, leadId: lead._id, natureza: "aquisicao", $and: visibleInteractions(policy, now) }, null, { session, sort: { ocorridaEm: 1 } }).lean()) as IMarketingInteraction | null
    const forms = [lead.submissaoOrigemId, ...(lead.submissoesAbsorvidas ?? []), ...(await MarketingInteraction.distinct("web.submissaoId", { companyId, leadId: lead._id, "web.submissaoId": { $type: "objectId" } }, { session }))]
    // A referência do WhatsApp (ZC-97) só autoriza a origem que ela trouxe: ao lado de outra aquisição, não vale para o lead.
    const references = await MarketingInteraction.distinct("web.referenciaId", { companyId, leadId: lead._id, natureza: "aquisicao", "web.referenciaId": { $type: "objectId" } }, { session })
    // Lead aberto por um formulário da Meta (ZC-96): não há mensagem, a associação pendente fica no recebimento.
    const formularioPendente = Boolean(await MarketingMetaReceipt.exists({ companyId, leadId: lead._id, criado: true, origemPendente: true }).session(session ?? null))
    // Fontes que divergem não são resolvidas por escolha: o contato fica sem identificação.
    const candidates = new Map([lead.contactId, conversation?.contactId, interacao?.contactId].filter((id): id is Types.ObjectId => Boolean(id)).map((id) => [String(id), id]))
    const contactId = candidates.size === 1 ? [...candidates.values()][0]! : null
    return {
        contactId,
        consents: contactId ? await loadConsents(String(companyId), contactId, undefined, session) : [],
        submissoes: new Set([...forms, ...(references ?? [])].filter(Boolean).map(String)),
        interacao: contactId ? interacao : null,
        origemPendente: message?.marketing?.estado === "pendente" || formularioPendente || (await isFormOriginPending(lead, session)),
    }
}
