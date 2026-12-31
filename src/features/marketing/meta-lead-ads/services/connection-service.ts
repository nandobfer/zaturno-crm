import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { MarketingMetaForm } from "@/lib/db/models/MarketingMetaForm"
import { MarketingMetaPage, type IMarketingMetaPage } from "@/lib/db/models/MarketingMetaPage"
import { MarketingMetaReceipt } from "@/lib/db/models/MarketingMetaReceipt"
import { MarketingMetaSession, type IMarketingMetaSession } from "@/lib/db/models/MarketingMetaSession"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { recordAudit } from "@/lib/audit/record"
import { decryptSecret, encryptSecret } from "@/lib/crypto/secretBox"
import { loggerFor } from "@/lib/logger"
import { getRetentionPolicy } from "../../services/policy-service"
import { loadMarketingSettings, marketingPlanAvailability } from "../../services/settings-service"
import { LEAD_ADS_UNAVAILABLE_MESSAGE, getLeadAdsConfig } from "../config"
import { LEAD_ADS } from "../constants"
import { exchangeLeadAdsCode, listAuthorizedPages, listPageForms, missingScopes, subscribeLeadgen, unsubscribeLeadgen, type AuthorizedPage } from "../graph/api"
import type { LeadGraphFailure } from "../graph/client"
import type { AuthorizedPageDto } from "../types"
import { recoverableReceipts } from "../utils/retention"
import { assertCanManageLeadAds } from "./access"
import { publishLeadAdsUpdated, publishReceiptsUpdated } from "./events"

/**
 * Conexão das páginas (ZC-96): a autorização é da pessoa e da empresa que a abriram, vale uma vez e por poucos minutos.
 * A página só fica operacional depois de a Meta confirmar a leitura dos formulários e a assinatura do `leadgen`.
 */
const PAGE_AUDIT_ENTITY = "MarketingMetaPagina"

const GRAPH_MESSAGES: Record<LeadGraphFailure, string> = {
    acesso: "A Meta recusou o acesso. Confira se você administra a página, se liberou todas as permissões e se tem acesso aos leads no Gerenciador de Negócios.",
    ausente: "A Meta não encontrou a página ou não a liberou para o Zaturno.",
    temporaria: "A Meta não respondeu agora. Tente de novo em instantes.",
    recusada: "A Meta recusou o pedido. Conecte de novo.",
}
export const graphFailure = (falha: LeadGraphFailure) => new DomainError(falha === "temporaria" ? 503 : 422, GRAPH_MESSAGES[falha], falha === "temporaria" ? "META_UNAVAILABLE" : "META_ACCESS_DENIED")

const sessionGone = () => new DomainError(410, "A autorização da Meta expirou ou já foi usada. Conecte de novo.", "META_SESSION_EXPIRED")

async function requireApp(): Promise<{ appId: string; appSecret: string }> {
    const { appId, appSecret, configId, verifyToken } = await getLeadAdsConfig()
    if (!appId || !appSecret || !configId || !verifyToken) throw new DomainError(409, LEAD_ADS_UNAVAILABLE_MESSAGE, "LEAD_ADS_UNAVAILABLE")
    return { appId, appSecret }
}

/** Marketing desligado ou fora do plano: motivo para mostrar; `null` = disponível. */
export async function leadAdsUnavailable(companyId: string): Promise<string | null> {
    const plan = await marketingPlanAvailability(companyId)
    if (!plan.available) return plan.reason
    return (await loadMarketingSettings(companyId)).ativo ? null : "Ligue o Marketing na aba Geral para receber os formulários da Meta."
}

export async function startAuthorization(ctx: CompanyContext, now = new Date()): Promise<{ sessaoId: string }> {
    await assertCanManageLeadAds(ctx)
    await requireApp()
    const reason = await leadAdsUnavailable(ctx.companyId)
    if (reason) throw new DomainError(409, reason, "MARKETING_DISABLED")
    await dbConnect()
    const owner = { companyId: new Types.ObjectId(ctx.companyId), userId: ctx.auth.userId }
    await MarketingMetaSession.deleteMany(owner)
    const session = await MarketingMetaSession.create({ ...owner, expiraEm: new Date(now.getTime() + LEAD_ADS.autorizacaoMs) })
    return { sessaoId: String(session._id) }
}

const sessionFilter = (ctx: CompanyContext, sessaoId: string, now: Date) => ({ _id: new Types.ObjectId(sessaoId), companyId: new Types.ObjectId(ctx.companyId), userId: ctx.auth.userId, expiraEm: { $gt: now } })

export async function completeAuthorization(ctx: CompanyContext, input: { sessaoId: string; code: string }, now = new Date()): Promise<AuthorizedPageDto[]> {
    await assertCanManageLeadAds(ctx)
    const app = await requireApp()
    await dbConnect()
    const where = sessionFilter(ctx, input.sessaoId, now)
    // Usada antes de chamar a Meta: o mesmo código nunca é trocado duas vezes.
    const claimed = await MarketingMetaSession.findOneAndUpdate({ ...where, usadaEm: null }, { $set: { usadaEm: now } }).lean()
    if (!claimed) throw sessionGone()
    const token = await exchangeLeadAdsCode(input.code, app)
    if (!token.ok) throw graphFailure(token.falha)
    const missing = await missingScopes(token.data, app)
    if (!missing.ok) throw graphFailure(missing.falha)
    if (missing.data.length > 0) throw new DomainError(422, `Faltou liberar na Meta: ${missing.data.join(", ")}. Conecte de novo e aceite todas as permissões.`, "META_PERMISSIONS_MISSING")
    const pages = await listAuthorizedPages(token.data)
    if (!pages.ok) throw graphFailure(pages.falha)
    if (pages.data.length === 0) throw new DomainError(422, "Nenhuma página foi liberada. Conecte de novo e escolha ao menos uma página que você administra.", "META_NO_PAGES")
    await MarketingMetaSession.updateOne(where, { $set: { paginas: encryptSecret(JSON.stringify(pages.data)) } })
    const connected = new Set(await MarketingMetaPage.distinct("pageId", { companyId: where.companyId, estado: "operacional" }))
    return pages.data.map((page) => ({ pageId: page.id, nome: page.nome, conectada: connected.has(page.id) }))
}

/** Conecta ou reconecta. A reconexão só troca o acesso: formulários, mapeamentos e recebimentos continuam. */
export async function connectPage(ctx: CompanyContext, input: { sessaoId: string; pageId: string }, now = new Date()): Promise<{ id: string }> {
    await assertCanManageLeadAds(ctx)
    const app = await requireApp()
    await dbConnect()
    const session = (await MarketingMetaSession.findOne(sessionFilter(ctx, input.sessaoId, now)).lean()) as IMarketingMetaSession | null
    if (!session?.paginas) throw sessionGone()
    const page = (JSON.parse(decryptSecret(session.paginas)) as AuthorizedPage[]).find((item) => item.id === input.pageId)
    if (!page) throw new DomainError(404, "Página não encontrada nesta autorização", "META_PAGE_NOT_FOUND")
    const forms = await listPageForms(page.id, page.token)
    if (!forms.ok) throw graphFailure(forms.falha)
    const subscribed = await subscribeLeadgen(page.id, page.token, app.appId)
    if (!subscribed.ok) throw graphFailure(subscribed.falha)
    if (!subscribed.data) throw new DomainError(422, "A Meta não confirmou o envio dos formulários desta página. Tente conectar de novo.", "META_SUBSCRIPTION_FAILED")

    const companyId = new Types.ObjectId(ctx.companyId)
    const before = (await MarketingMetaPage.findOne({ companyId, pageId: page.id }).lean()) as IMarketingMetaPage | null
    const saved = (await MarketingMetaPage.findOneAndUpdate(
        { companyId, pageId: page.id },
        { $set: { nome: page.nome, accessToken: encryptSecret(page.token), estado: "operacional", problema: null, assinadaEm: now, verificadaEm: now, conectadaPor: ctx.auth.userId } },
        { upsert: true, returnDocument: "after" },
    ).lean()) as IMarketingMetaPage
    // O que parou por falta de acesso volta à fila.
    await resumeReconnected({ companyId, pageId: page.id }, now)
    await recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade: PAGE_AUDIT_ENTITY, entidadeId: String(saved._id), acao: before ? "ATUALIZAR" : "CRIAR", antes: before ? { estado: before.estado } : undefined, depois: { nome: page.nome, estado: "operacional" } })
    loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId, module: "marketing" }).info({ paginaId: String(saved._id), reconexao: Boolean(before) }, "[lead-ads] Página conectada")
    const { saveForms } = await import("./form-service")
    await saveForms(companyId, page.id, forms.data, now)
    await publishLeadAdsUpdated(ctx.companyId)
    return { id: String(saved._id) }
}

async function resumeReconnected({ companyId, pageId }: Pick<IMarketingMetaPage, "companyId" | "pageId">, now: Date): Promise<void> {
    const { modifiedCount } = await MarketingMetaReceipt.updateMany({ companyId, pageId, estado: "reconexao", ...recoverableReceipts(await getRetentionPolicy(), now) }, { $set: { estado: "retentativa", proximaEm: now, tentativas: 0 } })
    if (modifiedCount > 0) await publishReceiptsUpdated(String(companyId))
}

export async function findPage(ctx: Pick<CompanyContext, "companyId">, id: string): Promise<IMarketingMetaPage> {
    await dbConnect()
    const page = Types.ObjectId.isValid(id) ? ((await MarketingMetaPage.findOne({ _id: id, companyId: ctx.companyId }).lean()) as IMarketingMetaPage | null) : null
    if (!page) throw new DomainError(404, "Página não encontrada")
    return page
}

/** A Meta recusou o acesso: a página espera reconexão. Só vale se o token recusado ainda for o atual. */
export async function markPageForReconnection(page: Pick<IMarketingMetaPage, "_id" | "companyId" | "accessToken">, problema: string): Promise<void> {
    const result = await MarketingMetaPage.updateOne({ _id: page._id, companyId: page.companyId, estado: "operacional", "accessToken.ct": page.accessToken?.ct }, { $set: { estado: "reconectar", problema } })
    if (result.modifiedCount > 0) await publishLeadAdsUpdated(String(page.companyId))
}

/** "Verificar acesso": confere a leitura e a assinatura e, se preciso, assina de novo. */
export async function verifyPage(ctx: CompanyContext, id: string, now = new Date()): Promise<void> {
    await assertCanManageLeadAds(ctx)
    const app = await requireApp()
    const page = await findPage(ctx, id)
    if (!page.accessToken) throw new DomainError(409, "Conecte a página de novo para verificar o acesso.", "META_PAGE_DISCONNECTED")
    const token = decryptSecret(page.accessToken)
    const forms = await listPageForms(page.pageId, token)
    const subscribed = forms.ok ? await subscribeLeadgen(page.pageId, token, app.appId) : forms
    if (!subscribed.ok) {
        if (subscribed.falha === "acesso" || subscribed.falha === "ausente") await markPageForReconnection(page, subscribed.falha)
        throw graphFailure(subscribed.falha)
    }
    if (!subscribed.data) throw new DomainError(422, "A Meta não confirmou o envio dos formulários desta página.", "META_SUBSCRIPTION_FAILED")
    const verified = await MarketingMetaPage.updateOne({ _id: page._id, companyId: page.companyId, "accessToken.ct": page.accessToken.ct }, { $set: { estado: "operacional", problema: null, assinadaEm: page.assinadaEm ?? now, verificadaEm: now } })
    // Uma consulta pode ter parado a página durante a verificação: o estado lido no começo não diz se há o que retomar.
    if (verified.matchedCount > 0) await resumeReconnected(page, now)
    await publishLeadAdsUpdated(ctx.companyId)
}

/** Apaga a credencial, pausa os formulários e cancela o que ainda não virou oportunidade. */
export async function disconnectPage(ctx: CompanyContext, id: string): Promise<void> {
    await assertCanManageLeadAds(ctx)
    const page = await findPage(ctx, id)
    if (page.estado === "desconectada") return
    const where = { companyId: page.companyId, pageId: page.pageId }
    await MarketingMetaPage.updateOne({ _id: page._id, companyId: page.companyId }, { $set: { estado: "desconectada", accessToken: null, problema: null, assinadaEm: null } })
    await MarketingMetaForm.updateMany(where, { $set: { ativo: false }, $inc: { versao: 1 } })
    // Quem está processando perde a reserva: ou a oportunidade já foi gravada inteira, ou nada é.
    await MarketingMetaReceipt.updateMany({ ...where, leadId: null, estado: { $nin: ["vinculado", "opt_out", "expirado", "cancelado"] } }, { $set: { estado: "cancelado", motivo: "pagina_desconectada", leadgenId: null, proximaEm: null, token: null } })
    // A assinatura é do app na página: outra empresa conectada a ela ainda precisa dos eventos.
    const { appId } = await getLeadAdsConfig()
    const shared = await MarketingMetaPage.exists({ pageId: page.pageId, estado: { $ne: "desconectada" } })
    if (page.accessToken && appId && !shared) await unsubscribeLeadgen(page.pageId, decryptSecret(page.accessToken), appId)
    await recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade: PAGE_AUDIT_ENTITY, entidadeId: id, acao: "ATUALIZAR", antes: { estado: page.estado }, depois: { estado: "desconectada" } })
    await publishReceiptsUpdated(ctx.companyId)
    await publishLeadAdsUpdated(ctx.companyId)
}
