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
import { CREDENTIAL_CONFIRMATION_MS, CREDENTIAL_PREFIX, type CredentialOperation } from "../constants"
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

interface CredentialProof {
    confirmacao: string
    /** Impressão da sessão que pediu a confirmação. */
    sessao: string
}
const sessionOf = (ctx: CompanyContext, sessao: string) => hashCredential(`${ctx.auth.userId}:${sessao}`)

/** A operação precisa combinar com o estado do site: emitir só sem credencial, trocar e revogar só com ela. */
function assertOperation(site: Pick<IMarketingSite, "credencial">, operacao: CredentialOperation): void {
    if (operacao === "emitir" && site.credencial) throw new DomainError(409, "Este site já tem uma credencial. Confirme a troca.", "CREDENTIAL_ALREADY_ACTIVE")
    if (operacao !== "emitir" && !site.credencial) throw new DomainError(409, "Este site não tem credencial ativa.", "CREDENTIAL_NOT_ACTIVE")
}

/** Abre a confirmação de uma operação; a anterior, se houver, deixa de valer. */
export async function confirmCredentialOperation(ctx: CompanyContext, siteId: string, operacao: CredentialOperation, sessao: string, now = new Date()): Promise<{ confirmacao: string }> {
    await assertCanConfigureMarketing(ctx)
    const site = await findSite(ctx, siteId)
    assertOperation(site, operacao)
    const confirmacao = opaqueId(32)
    await MarketingSite.updateOne(
        { _id: site._id, companyId: ctx.companyId },
        { $set: { confirmacaoCredencial: { hash: hashCredential(confirmacao), operacao, sessao: sessionOf(ctx, sessao), expiraEm: new Date(now.getTime() + CREDENTIAL_CONFIRMATION_MS) } } },
    )
    return { confirmacao }
}

/** Grava a operação e gasta a confirmação na mesma escrita: sem ela, a credencial atual continua valendo. */
async function changeCredential(ctx: CompanyContext, site: IMarketingSite, operacao: CredentialOperation, proof: CredentialProof, changes: Record<string, unknown>, now: Date): Promise<void> {
    const saved = await MarketingSite.updateOne(
        {
            _id: site._id,
            companyId: ctx.companyId,
            "credencial.hash": site.credencial?.hash ?? null,
            "confirmacaoCredencial.hash": hashCredential(proof.confirmacao),
            "confirmacaoCredencial.operacao": operacao,
            "confirmacaoCredencial.sessao": sessionOf(ctx, proof.sessao),
            "confirmacaoCredencial.expiraEm": { $gt: now },
        },
        { $set: { ...changes, confirmacaoCredencial: null } },
    )
    if (saved.matchedCount === 0) throw new DomainError(403, "Confirmação inválida, vencida ou já usada. Confirme de novo.", "CONFIRMATION_INVALID")
}

/** Emite ou troca a credencial: a anterior para de valer na hora e o valor só existe nesta resposta. */
export async function issueCredential(ctx: CompanyContext, siteId: string, { operacao, ...proof }: CredentialProof & { operacao: "emitir" | "trocar" }, now = new Date()): Promise<{ credencial: string; site: MarketingSiteDto }> {
    await assertCanConfigureMarketing(ctx)
    const before = await findSite(ctx, siteId)
    assertOperation(before, operacao)
    await assertPlanForActivation(ctx.companyId)
    const credencial = `${CREDENTIAL_PREFIX}${randomBytes(32).toString("base64url")}`
    const prefixo = credencial.slice(0, CREDENTIAL_PREFIX.length + 6)
    await changeCredential(ctx, before, operacao, proof, { credencial: { prefixo, hash: hashCredential(credencial), criadaEm: now, criadaPor: ctx.auth.userId }, ...(before.problema?.categoria === "credencial_invalida" ? { problema: null } : {}) }, now)
    await audit(ctx, "MarketingSiteCredencial", siteId, before.credencial ? "ATUALIZAR" : "CRIAR", before.credencial ? { prefixo: before.credencial.prefixo } : undefined, { prefixo })
    await publishMarketingUpdated(ctx.companyId)
    return { credencial, site: await getSite(ctx, siteId) }
}

export async function revokeCredential(ctx: CompanyContext, siteId: string, proof: CredentialProof, now = new Date()): Promise<MarketingSiteDto> {
    await assertCanConfigureMarketing(ctx)
    const before = await findSite(ctx, siteId)
    assertOperation(before, "revogar")
    await changeCredential(ctx, before, "revogar", proof, { credencial: null }, now)
    await audit(ctx, "MarketingSiteCredencial", siteId, "EXCLUIR", { prefixo: before.credencial!.prefixo })
    await publishMarketingUpdated(ctx.companyId)
    return getSite(ctx, siteId)
}
