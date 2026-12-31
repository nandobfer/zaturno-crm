import { Types } from "mongoose"
import { inTransaction } from "@/lib/db/transaction"
import { Conversation } from "@/lib/db/models/Conversation"
import type { ILead } from "@/lib/db/models/Lead"
import { MarketingConsent } from "@/lib/db/models/MarketingConsent"
import { MarketingEvidence } from "@/lib/db/models/MarketingEvidence"
import { MarketingInteraction, type IMarketingInteraction } from "@/lib/db/models/MarketingInteraction"
import { Message } from "@/lib/db/models/Message"
import type { CompanyContext } from "@/lib/auth/context"
import { recordAudit } from "@/lib/audit/record"
import { CONSENT_PURPOSES } from "../constants"
import type { ContactPrivacyDto, PrivacyErasureDto } from "../types"
import { assertMarketing, findMarketingContact } from "./access"
import { endAuthorizations, publishContactLeads } from "./consent-service"
import { refreshLeadOrigin, toInteractionDto, visibleInteractions } from "./journey-query"
import { getRetentionPolicy } from "./policy-service"

const PREVIEW = 50

/** Dados publicitários de um contato: interações disponíveis e as quantidades do que está guardado (sem ids do clique). */
export async function getContactPrivacy(ctx: CompanyContext, contactId: string, now = new Date()): Promise<ContactPrivacyDto> {
    assertMarketing(ctx, "marketing.privacy")
    const contact = await findMarketingContact(ctx, contactId)
    const policy = await getRetentionPolicy()
    const where = { companyId: new Types.ObjectId(ctx.companyId), contactId: contact._id }
    const [docs, totalInteracoes, evidencias, manifestacoes] = await Promise.all([
        MarketingInteraction.find({ ...where, $and: visibleInteractions(policy, now) }).sort({ ocorridaEm: -1, _id: -1 }).limit(PREVIEW).lean() as Promise<IMarketingInteraction[]>,
        MarketingInteraction.countDocuments(where),
        MarketingEvidence.countDocuments(where),
        MarketingConsent.countDocuments(where),
    ])
    return { contactId, contatoNome: contact.nome?.trim() || "Contato sem nome", interacoes: docs.map(toInteractionDto), totalInteracoes, evidencias, manifestacoes }
}

/**
 * Elimina os dados publicitários do contato: interações, evidências e o contexto do anúncio nas mensagens. As
 * autorizações são encerradas e só o comprovante fica, pelo prazo da política. Conversas, leads, cotações, propostas e
 * campanhas não mudam.
 */
export async function eraseContactMarketing(ctx: CompanyContext, contactId: string, now = new Date()): Promise<PrivacyErasureDto> {
    assertMarketing(ctx, "marketing.privacy")
    const contact = await findMarketingContact(ctx, contactId)
    const policy = await getRetentionPolicy()
    const company = new Types.ObjectId(ctx.companyId)
    const where = { companyId: company, contactId: contact._id }
    const result = await inTransaction(async (session) => {
        for (const finalidade of CONSENT_PURPOSES) await endAuthorizations({ companyId: ctx.companyId, contactId: contact._id, finalidade, ate: now, em: now, por: ctx.auth.userId, policy }, session)
        const leadIds = await MarketingInteraction.distinct("leadId", where, { session })
        const evidencias = await MarketingEvidence.deleteMany(where, { session })
        const interacoes = await MarketingInteraction.deleteMany(where, { session })
        const conversations = (await Conversation.find(where, "_id", { session }).lean()) as Array<{ _id: Types.ObjectId }>
        const messages = { companyId: company, conversationId: { $in: conversations.map((item) => item._id) } }
        await Message.updateMany({ ...messages, "conteudo.origemAnuncio": { $exists: true } }, { $unset: { "conteudo.origemAnuncio": "" } }, { session })
        // Em qualquer estado; o resto do controle fica, para a associação pendente ainda registrar a oportunidade.
        await Message.updateMany({ ...messages, "marketing.estado": { $exists: true } }, { $set: { "marketing.origem": null, "marketing.evidencia": null } }, { session })
        const leads: ILead[] = []
        for (const id of leadIds) {
            const lead = await refreshLeadOrigin(ctx.companyId, id as Types.ObjectId, { session, now, policy })
            if (lead) leads.push(lead)
        }
        return { interacoes: interacoes.deletedCount, evidencias: evidencias.deletedCount, leads }
    })
    await recordAudit({
        companyId: ctx.companyId,
        userId: ctx.auth.userId,
        authId: ctx.auth.authId,
        entidade: "MarketingPrivacidade",
        entidadeId: contactId,
        acao: "EXCLUIR",
        depois: { interacoes: result.interacoes, evidencias: result.evidencias },
    })
    await publishContactLeads(ctx.companyId, contact, result.leads)
    return { interacoes: result.interacoes, evidencias: result.evidencias }
}
