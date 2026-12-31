import { Types, type ClientSession } from "mongoose"
import { inTransaction } from "@/lib/db/transaction"
import { Conversation } from "@/lib/db/models/Conversation"
import type { ILead } from "@/lib/db/models/Lead"
import { Lead } from "@/lib/db/models/Lead"
import { MarketingConsent, type IMarketingConsent } from "@/lib/db/models/MarketingConsent"
import { Contact, type IContact } from "@/lib/db/models/Contact"
import { Message } from "@/lib/db/models/Message"
import { User } from "@/lib/db/models/User"
import { DomainError, fieldDomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { recordAudit } from "@/lib/audit/record"
import { CONSENT_PURPOSES, type ConsentPurpose } from "../constants"
import type { ConsentRegisterInput } from "../schemas"
import type { ContactConsentsDto, MarketingConsentDto } from "../types"
import { compareConsents, currentConsent } from "../utils/eligibility"
import { effectiveExpiry, newExpiry, termsAt, addDays, type RetentionPolicy } from "../utils/expiration"
import { assertMarketing, findMarketingContact } from "./access"
import { closeConversions } from "../conversions/services/conversion-privacy"
import { awaitDepartures } from "../conversions/services/meta-departure"
import { blockSharing, discardWebOrigins } from "../sites/services/web-privacy"
import { closeInteractions } from "./consent-effects"
import { publishLeadOrigin } from "./events"
import { getRetentionPolicy } from "./policy-service"
import { currentText, loadMarketingSettings, marketingPlanAvailability } from "./settings-service"

/**
 * Manifestações do contato (ZC-93, D2): registro assistido de algo que o contato já disse. Nada aqui é pedido pelo
 * WhatsApp nem deduzido do clique, da conversa ou do descadastro de mensagens.
 */
const CONSENT_AUDIT_ENTITY = "MarketingAutorizacao"

export async function loadConsents(companyId: string, contactId: Types.ObjectId, finalidade?: ConsentPurpose, session?: ClientSession): Promise<IMarketingConsent[]> {
    return (await MarketingConsent.find({ companyId: new Types.ObjectId(companyId), contactId, ...(finalidade ? { finalidade } : {}) }, null, { session }).lean()) as IMarketingConsent[]
}

/**
 * Toda gravação de manifestação e a associação que depende dela passam pelo contato, na mesma transação: gravar o mesmo
 * documento faz a segunda falhar, refazer e enxergar a primeira. Sem isto, uma recusa e uma autorização novas não se veem.
 */
export async function lockContactConsents(companyId: string, contactId: Types.ObjectId, session?: ClientSession): Promise<void> {
    await Contact.updateOne({ _id: contactId, companyId: new Types.ObjectId(companyId) }, { $inc: { marketingRevisao: 1 } }, { session, timestamps: false })
}

/** Encerramento com a retenção do comprovante pela política em vigor na data em que a autorização terminou. */
export function closing(policy: RetentionPolicy, em: Date, por: string | null): NonNullable<IMarketingConsent["encerramento"]> {
    const terms = termsAt(policy, em)
    return { em, por, politicaVersao: terms.versao, venceEm: addDays(em, terms.prazos.retencaoComprovantes) }
}

const contactName = (contact: Pick<IContact, "nome">) => contact.nome?.trim() || "Contato sem nome"

function consentDto(record: IMarketingConsent, policy: RetentionPolicy, now: Date, names: Map<string, string>): MarketingConsentDto {
    const expiry = record.validaAte ? effectiveExpiry(policy, "validadeAutorizacao", { marco: record.manifestadaEm, venceEm: record.validaAte, versao: record.politicaVersao }) : null
    const expired = record.estado === "autorizada" && (!expiry || expiry <= now)
    return {
        id: String(record._id),
        finalidade: record.finalidade,
        estado: expired ? "expirada" : record.estado,
        fonte: record.fonte,
        textoVersao: record.textoVersao,
        evidenciaRef: record.evidenciaRef,
        manifestadaEm: record.manifestadaEm.toISOString(),
        registradaEm: record.registradaEm.toISOString(),
        registradaPorNome: names.get(record.registradaPor) ?? null,
        validaAte: record.estado === "autorizada" ? (expiry?.toISOString() ?? null) : null,
    }
}

async function toDto(companyId: string, contact: IContact, now: Date): Promise<ContactConsentsDto> {
    const [records, policy, settings, plan] = await Promise.all([loadConsents(companyId, contact._id), getRetentionPolicy(), loadMarketingSettings(companyId), marketingPlanAvailability(companyId, now)])
    // Comprovante com a retenção vencida não aparece, mesmo antes da limpeza.
    const kept = records.filter((record) => !record.encerramento || effectiveExpiry(policy, "retencaoComprovantes", { marco: record.encerramento.em, venceEm: record.encerramento.venceEm, versao: record.encerramento.politicaVersao }) > now)
    const authors = [...new Set(kept.map((record) => record.registradaPor))].filter((id) => Types.ObjectId.isValid(id))
    const users = authors.length ? ((await User.find({ _id: { $in: authors } }).select("nome").lean()) as unknown as Array<{ _id: Types.ObjectId; nome?: string }>) : []
    const names = new Map(users.map((user) => [String(user._id), user.nome ?? "Pessoa sem nome"]))
    return {
        contactId: String(contact._id),
        contatoNome: contactName(contact),
        situacao: CONSENT_PURPOSES.map((finalidade) => {
            const current = currentConsent(kept.filter((record) => record.finalidade === finalidade), policy, now)
            return { finalidade, estado: current.estado, validaAte: current.validaAte?.toISOString() ?? null, conflito: current.conflito }
        }),
        historico: [...kept].sort(compareConsents).reverse().map((record) => consentDto(record, policy, now, names)),
        textos: settings.finalidades.flatMap((finalidade) => {
            const text = currentText(settings.textos, finalidade)
            return text ? [{ finalidade, versao: text.versao, texto: text.texto }] : []
        }),
        indisponivel: !plan.available ? plan.reason : !settings.ativo ? "O Marketing está desligado nesta empresa." : null,
    }
}

export async function getContactConsents(ctx: CompanyContext, contactId: string, now = new Date()): Promise<ContactConsentsDto> {
    assertMarketing(ctx, "marketing.view", "marketing.consent")
    return toDto(ctx.companyId, await findMarketingContact(ctx, contactId), now)
}

/** Avisa as telas do contato (sem o que mudou): os leads corrigidos e os abertos dele. */
async function publishContactLeads(companyId: string, contact: IContact, changed: readonly ILead[]): Promise<void> {
    const owner = contact.clientId ? { clientId: contact.clientId } : { clientId: null, contactId: contact._id }
    const own = (await Lead.find({ companyId: new Types.ObjectId(companyId), ...owner, emAndamento: true }).select("_id companyId filialId").lean()) as ILead[]
    for (const lead of new Map([...changed, ...own].map((item) => [String(item._id), item])).values()) await publishLeadOrigin(lead)
}

/** Encerra as autorizações vigentes da finalidade e o que dependia delas. */
export async function endAuthorizations(
    input: { companyId: string; contactId: Types.ObjectId; finalidade: ConsentPurpose; ate: Date; em: Date; por: string | null; policy: RetentionPolicy },
    session?: ClientSession,
): Promise<{ ids: Types.ObjectId[]; leads: ILead[] }> {
    const { companyId, contactId, finalidade, em } = input
    // Antes de procurar autorização: o envio de formulário pode ainda não ter gravado a dele (ZC-94).
    await (finalidade === "atribuicao" ? discardWebOrigins : blockSharing)({ companyId, contactId, ate: input.ate, em }, session)
    const active = (await loadConsents(companyId, contactId, finalidade, session)).filter((record) => record.estado === "autorizada" && record.manifestadaEm <= input.ate)
    const ids = active.map((record) => record._id)
    const {MarketingReconciliation}=await import("@/lib/db/models/MarketingReconciliation")
    await MarketingReconciliation.updateMany({companyId},{$set:{resultados:[],leads:0,vendas:0,cursor:null,estado:"pendente",token:null,ate:null,inicio:em,corte:em,fim:null,motivo:"Atualização de privacidade"}},{session})
    if (ids.length === 0) return { ids, leads: [] }
    await MarketingConsent.updateMany({ _id: { $in: ids }, companyId: new Types.ObjectId(companyId), estado: "autorizada" }, { $set: { estado: "revogada", encerramento: closing(input.policy, em, input.por) } }, { session })
    const leads = finalidade === "atribuicao" ? await closeInteractions(companyId, ids, em, session) : []
    if (finalidade === "atribuicao") await dropPendingEvidence(companyId, contactId, session)
    const conversions = await closeConversions(companyId, ids, "autorizacao_encerrada", session)
    return { ids, leads: [...leads, ...conversions] }
}

/** Evidência ainda guardada em mensagem com a associação pendente. */
export async function dropPendingEvidence(companyId: string, contactId: Types.ObjectId, session?: ClientSession): Promise<void> {
    const company = new Types.ObjectId(companyId)
    const conversations = (await Conversation.find({ companyId: company, contactId }, "_id", { session }).lean()) as Array<{ _id: Types.ObjectId }>
    await Message.updateMany({ companyId: company, conversationId: { $in: conversations.map((item) => item._id) }, "marketing.estado": "pendente" }, { $set: { "marketing.evidencia": null } }, { session })
}

export async function registerConsent(ctx: CompanyContext, contactId: string, input: ConsentRegisterInput, now = new Date()): Promise<ContactConsentsDto> {
    assertMarketing(ctx, "marketing.consent")
    const contact = await findMarketingContact(ctx, contactId)
    const manifestadaEm = new Date(input.manifestadaEm)
    if (manifestadaEm > now) throw fieldDomainError(422, "A manifestação não pode estar no futuro", "CONSENT_IN_FUTURE", "manifestadaEm")
    const settings = await loadMarketingSettings(ctx.companyId)
    const known = settings.textos.some((text) => text.finalidade === input.finalidade && text.versao === input.textoVersao)
    const policy = await getRetentionPolicy()
    const authorizing = input.manifestacao === "autorizada"
    if (authorizing) {
        const plan = await marketingPlanAvailability(ctx.companyId, now)
        if (!plan.available) throw new DomainError(409, plan.reason!, "MARKETING_PLAN_UNAVAILABLE")
        if (!settings.ativo) throw new DomainError(409, "Ligue o Marketing em Configurações antes de registrar autorizações.", "MARKETING_DISABLED")
        if (!settings.finalidades.includes(input.finalidade)) throw fieldDomainError(422, "Esta finalidade não está habilitada na empresa", "MARKETING_PURPOSE_DISABLED", "finalidade")
    }
    if (!known && (authorizing || input.textoVersao !== 0)) throw fieldDomainError(422, "Escolha a versão do texto apresentada ao contato", "CONSENT_TEXT_UNKNOWN", "textoVersao")
    const expiry = newExpiry(policy, "validadeAutorizacao", manifestadaEm)
    if (authorizing && expiry.venceEm <= now) throw fieldDomainError(422, "Esta manifestação já passou da validade: peça uma nova ao contato", "CONSENT_EXPIRED", "manifestadaEm")

    const _id = new Types.ObjectId()
    const { leads, encerradas, consentIds } = await inTransaction(async (session) => {
        await lockContactConsents(ctx.companyId, contact._id, session)
        await MarketingConsent.create(
            [
                {
                    _id,
                    companyId: new Types.ObjectId(ctx.companyId),
                    contactId: contact._id,
                    finalidade: input.finalidade,
                    estado: input.manifestacao,
                    fonte: input.fonte,
                    textoVersao: input.textoVersao,
                    evidenciaRef: input.evidenciaRef,
                    manifestadaEm,
                    registradaEm: now,
                    registradaPor: ctx.auth.userId,
                    politicaVersao: policy.versao,
                    validaAte: authorizing ? expiry.venceEm : null,
                    encerramento: authorizing ? null : closing(policy, manifestadaEm, ctx.auth.userId),
                },
            ],
            { session },
        )
        if (authorizing) return { leads: [] as ILead[], encerradas: 0, consentIds: [] as Types.ObjectId[] }
        const ended = await endAuthorizations({ companyId: ctx.companyId, contactId: contact._id, finalidade: input.finalidade, ate: manifestadaEm, em: now, por: ctx.auth.userId, policy }, session)
        return { leads: ended.leads, encerradas: ended.ids.length, consentIds: ended.ids }
    })
    await recordAudit({
        companyId: ctx.companyId,
        userId: ctx.auth.userId,
        authId: ctx.auth.authId,
        entidade: CONSENT_AUDIT_ENTITY,
        entidadeId: String(_id),
        acao: "CRIAR",
        depois: { contactId, finalidade: input.finalidade, estado: input.manifestacao, fonte: input.fonte, textoVersao: input.textoVersao, manifestadaEm: manifestadaEm.toISOString(), autorizacoesEncerradas: encerradas },
    })
    if (encerradas > 0) await awaitDepartures(new Types.ObjectId(ctx.companyId), { consentIds })
    await publishContactLeads(ctx.companyId, contact, leads)
    return toDto(ctx.companyId, contact, now)
}

export async function revokeConsent(ctx: CompanyContext, contactId: string, finalidade: ConsentPurpose, now = new Date()): Promise<ContactConsentsDto> {
    assertMarketing(ctx, "marketing.consent")
    const contact = await findMarketingContact(ctx, contactId)
    const policy = await getRetentionPolicy()
    const ended = await inTransaction(async (session) => {
        await lockContactConsents(ctx.companyId, contact._id, session)
        return endAuthorizations({ companyId: ctx.companyId, contactId: contact._id, finalidade, ate: now, em: now, por: ctx.auth.userId, policy }, session)
    })
    if (ended.ids.length === 0) throw new DomainError(409, "Não há autorização para revogar nesta finalidade.", "CONSENT_NOT_ACTIVE")
    await recordAudit({
        companyId: ctx.companyId,
        userId: ctx.auth.userId,
        authId: ctx.auth.authId,
        entidade: CONSENT_AUDIT_ENTITY,
        entidadeId: String(ended.ids[0]),
        acao: "ATUALIZAR",
        antes: { estado: "autorizada" },
        depois: { estado: "revogada", contactId, finalidade, autorizacoesEncerradas: ended.ids.length },
    })
    // A revogação só conclui depois das chamadas à Meta já autorizadas.
    await awaitDepartures(new Types.ObjectId(ctx.companyId), { consentIds: ended.ids })
    await publishContactLeads(ctx.companyId, contact, ended.leads)
    return toDto(ctx.companyId, contact, now)
}

export { publishContactLeads }
