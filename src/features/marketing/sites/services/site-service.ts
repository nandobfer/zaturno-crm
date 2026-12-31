import { randomBytes } from "node:crypto"
import { Types } from "mongoose"
import { MarketingSite, type IMarketingSite } from "@/lib/db/models/MarketingSite"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { dbConnect } from "@/lib/db"
import { recordAudit } from "@/lib/audit/record"
import { assertCanConfigureMarketing } from "../../services/access"
import { publishMarketingUpdated } from "../../services/events"
import { marketingPlanAvailability } from "../../services/settings-service"
import { CREDENTIAL_PREFIX } from "../constants"
import type { SiteCreateData, SiteUpdateData } from "../schemas"
import type { MarketingSiteDto } from "../types"
import { editConflict, findSite } from "./site-access"
import { getSite } from "./site-query"
import { hashCredential, opaqueId } from "./signing"

/** Cadastro dos sites (ZC-94). Nasce sem receber; ligar exige o Marketing no plano, pausar é sempre possível. */
const auditView = ({ nome, origens, ativo }: Pick<IMarketingSite, "nome" | "origens" | "ativo">) => ({ nome, origens, ativo })

async function audit(ctx: CompanyContext, entidade: string, siteId: string, acao: "CRIAR" | "ATUALIZAR" | "EXCLUIR", antes?: Record<string, unknown>, depois?: Record<string, unknown>): Promise<void> {
    await recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade, entidadeId: siteId, acao, antes, depois })
}

export async function assertPlanForActivation(companyId: string): Promise<void> {
    const plan = await marketingPlanAvailability(companyId)
    if (!plan.available) throw new DomainError(409, plan.reason!, "MARKETING_PLAN_UNAVAILABLE")
}

export async function createSite(ctx: CompanyContext, input: SiteCreateData, now = new Date()): Promise<MarketingSiteDto> {
    await assertCanConfigureMarketing(ctx)
    await dbConnect()
    const site = await MarketingSite.create({ companyId: new Types.ObjectId(ctx.companyId), publicId: opaqueId(), ...input, ativo: false, versao: 1, createdBy: ctx.auth.userId, createdAt: now, updatedBy: ctx.auth.userId, updatedAt: now })
    const id = String(site._id)
    await audit(ctx, "MarketingSite", id, "CRIAR", undefined, auditView({ ...input, ativo: false }))
    await publishMarketingUpdated(ctx.companyId)
    return getSite(ctx, id)
}

export async function updateSite(ctx: CompanyContext, siteId: string, { versao, ...changes }: SiteUpdateData, now = new Date()): Promise<MarketingSiteDto> {
    await assertCanConfigureMarketing(ctx)
    const before = await findSite(ctx, siteId)
    if (before.versao !== versao) throw editConflict()
    if (changes.ativo && !before.ativo) await assertPlanForActivation(ctx.companyId)
    const next = { nome: changes.nome ?? before.nome, origens: changes.origens ?? before.origens, ativo: changes.ativo ?? before.ativo }
    const saved = await MarketingSite.updateOne({ _id: before._id, companyId: ctx.companyId, versao }, { $set: { ...next, ...(changes.origens ? { problema: null } : {}), updatedBy: ctx.auth.userId, updatedAt: now }, $inc: { versao: 1 } })
    if (saved.matchedCount === 0) throw editConflict()
    await audit(ctx, "MarketingSite", siteId, "ATUALIZAR", auditView(before), auditView(next))
    await publishMarketingUpdated(ctx.companyId)
    return getSite(ctx, siteId)
}

/** Emite ou troca a credencial: a anterior para de valer na hora e o valor só existe nesta resposta. */
export async function issueCredential(ctx: CompanyContext, siteId: string, now = new Date()): Promise<{ credencial: string; site: MarketingSiteDto }> {
    await assertCanConfigureMarketing(ctx)
    const before = await findSite(ctx, siteId)
    await assertPlanForActivation(ctx.companyId)
    const credencial = `${CREDENTIAL_PREFIX}${randomBytes(32).toString("base64url")}`
    const prefixo = credencial.slice(0, CREDENTIAL_PREFIX.length + 6)
    // Duas trocas simultâneas: só uma mostra um valor que continua valendo.
    const saved = await MarketingSite.updateOne(
        { _id: before._id, companyId: ctx.companyId, "credencial.hash": before.credencial?.hash ?? null },
        { $set: { credencial: { prefixo, hash: hashCredential(credencial), criadaEm: now, criadaPor: ctx.auth.userId }, ...(before.problema?.categoria === "credencial_invalida" ? { problema: null } : {}) } },
    )
    if (saved.matchedCount === 0) throw editConflict()
    await audit(ctx, "MarketingSiteCredencial", siteId, before.credencial ? "ATUALIZAR" : "CRIAR", before.credencial ? { prefixo: before.credencial.prefixo } : undefined, { prefixo })
    await publishMarketingUpdated(ctx.companyId)
    return { credencial, site: await getSite(ctx, siteId) }
}

export async function revokeCredential(ctx: CompanyContext, siteId: string): Promise<MarketingSiteDto> {
    await assertCanConfigureMarketing(ctx)
    const before = await findSite(ctx, siteId)
    if (!before.credencial) throw new DomainError(409, "Este site não tem credencial ativa.", "CREDENTIAL_NOT_ACTIVE")
    await MarketingSite.updateOne({ _id: before._id, companyId: ctx.companyId }, { $set: { credencial: null } })
    await audit(ctx, "MarketingSiteCredencial", siteId, "EXCLUIR", { prefixo: before.credencial.prefixo })
    await publishMarketingUpdated(ctx.companyId)
    return getSite(ctx, siteId)
}
