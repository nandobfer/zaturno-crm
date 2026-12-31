import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Lead, type ILead } from "@/lib/db/models/Lead"
import { MarketingMetaForm, type IMarketingMetaForm } from "@/lib/db/models/MarketingMetaForm"
import { MarketingMetaReceipt, type IMarketingMetaReceipt } from "@/lib/db/models/MarketingMetaReceipt"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { recordAudit } from "@/lib/audit/record"
import { leadScopeFilter } from "@/features/funnel/services/lead-access"
import { assertCanConfigureMarketing, assertMarketing, canConfigureMarketing } from "../../services/access"
import { getRetentionPolicy } from "../../services/policy-service"
import { BLOCKED_STATES, RECEIPT_REASONS, RECEIPT_STATE_LABELS, type ReceiptReason } from "../constants"
import type { MetaReceiptQuery } from "../schemas"
import type { MetaReceiptDto, MetaReceiptListDto } from "../types"
import { publishReceiptsUpdated } from "./events"
import { overdueReceipts, receiptExpiry } from "../utils/retention"
import { kickLeadAdsQueue } from "./processing"

/** Consulta e recuperação dos recebimentos (ZC-96): nunca devolvem resposta, identidade nem id da Meta. */
const RECOVERABLE = [...BLOCKED_STATES, "retentativa"] as const

/** Alcança a empresa inteira (sem limite de filial nem de carteira)? Vale também para o que é contado dos recebimentos. */
export async function seesEverything(ctx: CompanyContext): Promise<boolean> {
    const scope = await ctx.scope(ctx.can("marketing.view") ? "marketing.view" : "marketing.configure")
    return scope.allowed && (!scope.dimensions.filial || scope.dimensions.filial.kind === "global") && (!scope.dimensions.carteira || scope.dimensions.carteira.kind === "global")
}

/** Id gravado no recebimento → lead que a pessoa alcança (o que ficou, depois de uma mescla). */
async function reachableLeads(ctx: CompanyContext, ids: Types.ObjectId[]): Promise<Map<string, string>> {
    if (ids.length === 0 || !ctx.can("funnel.view")) return new Map()
    const leads = (await Lead.find({ $and: [await leadScopeFilter(ctx), { $or: [{ _id: { $in: ids } }, { leadsAbsorvidos: { $in: ids } }] }] }).select("_id leadsAbsorvidos").lean()) as Array<Pick<ILead, "_id" | "leadsAbsorvidos">>
    return new Map(leads.flatMap((lead) => [lead._id, ...(lead.leadsAbsorvidos ?? [])].map((id): [string, string] => [String(id), String(lead._id)])))
}

const canRecover = (doc: IMarketingMetaReceipt) => Boolean(doc.leadgenId) && ((RECOVERABLE as readonly string[]).includes(doc.estado) || (doc.estado === "vinculado" && doc.camposPendentes.length > 0))

export async function listReceipts(ctx: CompanyContext, query: MetaReceiptQuery, now = new Date()): Promise<MetaReceiptListDto> {
    assertMarketing(ctx, "marketing.view")
    await dbConnect()
    const companyId = new Types.ObjectId(ctx.companyId)
    const policy = await getRetentionPolicy()
    // O prazo vencido já vale na leitura, com ou sem a limpeza feita.
    const overdue = { $and: [{ leadgenId: { $ne: null } }, overdueReceipts(policy, now)] }
    const where: Record<string, unknown> = { companyId }
    if (query.estado === "expirado") where.$or = [{ estado: "expirado" }, { leadId: null, ...overdue }]
    else if (query.estado) Object.assign(where, { estado: query.estado }, query.estado === "vinculado" ? {} : { $nor: [overdue] })
    else if (query.pendentes) where.$nor = [overdue]
    if (query.pendentes && !query.estado) where.$or = [{ estado: { $in: RECOVERABLE } }, { estado: "vinculado", "camposPendentes.0": { $exists: true } }]
    if (query.formularioId) {
        const form = (await MarketingMetaForm.findOne({ _id: query.formularioId, companyId }).select("pageId formId").lean()) as Pick<IMarketingMetaForm, "pageId" | "formId"> | null
        if (!form) throw new DomainError(404, "Formulário não encontrado")
        Object.assign(where, { pageId: form.pageId, formId: form.formId })
    }
    // Quem não alcança a empresa inteira vê só o que virou oportunidade ao alcance dela.
    if (!(await seesEverything(ctx))) {
        const linked = (await MarketingMetaReceipt.distinct("leadId", { ...where, leadId: { $ne: null } })) as Types.ObjectId[]
        where.leadId = { $in: [...(await reachableLeads(ctx, linked)).keys()].map((id) => new Types.ObjectId(id)) }
    }
    const [docs, total, forms] = await Promise.all([
        MarketingMetaReceipt.find(where).sort({ recebidaEm: -1, _id: -1 }).skip((query.page - 1) * query.limit).limit(query.limit).lean() as Promise<IMarketingMetaReceipt[]>,
        MarketingMetaReceipt.countDocuments(where),
        MarketingMetaForm.find({ companyId }).select("pageId formId nome").lean() as Promise<IMarketingMetaForm[]>,
    ])
    const leads = await reachableLeads(ctx, docs.flatMap((doc) => (doc.leadId ? [doc.leadId] : [])))
    const manages = await canConfigureMarketing(ctx)
    const itens = docs.map((doc): MetaReceiptDto => {
        const form = forms.find((item) => item.pageId === doc.pageId && item.formId === doc.formId)
        const venceEm = doc.leadgenId ? receiptExpiry(policy, doc) : null
        const vencido = Boolean(venceEm && venceEm <= now)
        const estado = vencido && !doc.leadId ? "expirado" : doc.estado
        const motivo = estado === doc.estado ? doc.motivo : "prazo_encerrado"
        return {
            id: String(doc._id),
            formularioId: form ? String(form._id) : null,
            formularioNome: form?.nome ?? "Formulário removido",
            estado,
            estadoLabel: RECEIPT_STATE_LABELS[estado],
            explicacao: motivo && estado !== "processando" ? (RECEIPT_REASONS[motivo as ReceiptReason]?.texto ?? null) : doc.camposPendentes.length ? "Alguns dados não puderam ser gravados na ficha. Vincule o contato a um cliente ou corrija os campos e tente de novo." : null,
            camposPendentes: doc.camposPendentes,
            recebidaEm: doc.recebidaEm.toISOString(),
            resolvidaEm: doc.resolvidaEm?.toISOString() ?? null,
            expiraEm: vencido ? null : (venceEm?.toISOString() ?? null),
            leadId: doc.leadId ? (leads.get(String(doc.leadId)) ?? null) : null,
            criado: doc.criado,
            podeRecuperar: manages && !vencido && canRecover(doc),
        }
    })
    return { itens, page: query.page, limit: query.limit, total }
}

export async function recoverReceipt(ctx: CompanyContext, id: string, now = new Date()): Promise<{ id: string }> {
    await assertCanConfigureMarketing(ctx)
    await dbConnect()
    const doc = Types.ObjectId.isValid(id) ? ((await MarketingMetaReceipt.findOne({ _id: id, companyId: ctx.companyId }).lean()) as IMarketingMetaReceipt | null) : null
    if (!doc) throw new DomainError(404, "Recebimento não encontrado")
    const refused = () => new DomainError(409, "Este recebimento não pode ser processado de novo.", "RECEIPT_NOT_RECOVERABLE")
    const policy = await getRetentionPolicy()
    if (!canRecover(doc) || receiptExpiry(policy, doc) <= now) throw refused()
    const result = await MarketingMetaReceipt.updateOne({ _id: doc._id, companyId: ctx.companyId, estado: doc.estado, token: null }, { $set: { proximaEm: now, tentativas: 0, ...(doc.leadId ? {} : { estado: "retentativa" }) } })
    if (result.matchedCount === 0) throw refused()
    await recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade: "MarketingMetaRecebimento", entidadeId: id, acao: "EXECUTAR", antes: { estado: doc.estado, motivo: doc.motivo }, depois: { acao: "recuperar" } })
    await publishReceiptsUpdated(ctx.companyId, doc.leadId)
    kickLeadAdsQueue()
    return { id }
}
