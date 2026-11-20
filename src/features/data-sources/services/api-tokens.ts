import { createHash, randomBytes } from "node:crypto"
import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { CompanyApiToken, type ICompanyApiToken } from "@/lib/db/models/CompanyApiToken"
import { createAuditContext } from "@/lib/db/plugins/audit.plugin"
import { recordAudit } from "@/lib/audit/record"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import type { ApiTokenInput, InboundEntity } from "../schemas"
import type { ApiTokenDto } from "../types"

export type { ApiTokenDto }

/**
 * Tokens da API de entrada por empresa (ADR 0001; STD-027): gerar (o valor aparece uma vez),
 * listar (só prefixo e metadados), revogar e autenticar. Hash SHA-256 no banco. A lista da empresa
 * inclui, só para leitura, os tokens do SISTEMA que a alcançam (`system-api-tokens.ts`).
 */

const TOKEN_PREFIX = "crm_"
/** Atualizar "último uso" no máximo a cada 5 min (não escreve a cada chamada). */
const LAST_USE_THROTTLE_MS = 5 * 60_000

export interface InboundToken {
    id: string
    /** Empresas que o token alcança: a dele (token da empresa) ou as escolhidas (token do sistema). */
    companyIds: string[]
    sistema: boolean
    prefixo: string
    entidades: InboundEntity[]
}

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex")

/** Valor novo (`crm_…`, ou `crm_sys_…` do sistema), o prefixo visível e o hash que vai para o banco. */
export function newTokenValue(sistema = false): { token: string; prefixo: string; hash: string } {
    const prefix = sistema ? `${TOKEN_PREFIX}sys_` : TOKEN_PREFIX
    const token = `${prefix}${randomBytes(32).toString("base64url")}`
    return { token, prefixo: token.slice(0, prefix.length + 8), hash: hashToken(token) }
}

function toDto(token: ICompanyApiToken & { createdAt?: Date }): ApiTokenDto {
    return {
        id: String(token._id),
        nome: token.nome,
        prefixo: token.prefixo,
        entidades: token.entidades as InboundEntity[],
        criadoEm: new Date(token.createdAt ?? Date.now()).toISOString(),
        ultimoUsoEm: token.ultimoUsoEm ? new Date(token.ultimoUsoEm).toISOString() : null,
        sistema: !token.companyId,
    }
}

export async function listApiTokens(ctx: CompanyContext): Promise<ApiTokenDto[]> {
    await dbConnect()
    const rows = await CompanyApiToken.find({ $or: [{ companyId: ctx.companyId }, { companyIds: ctx.companyId }], revogadoEm: null }).sort({ createdAt: -1 }).lean()
    return (rows as Array<ICompanyApiToken & { createdAt?: Date }>).map(toDto)
}

/** Gera um token; o valor (`token`) só existe nesta resposta. */
export async function createApiToken(ctx: CompanyContext, input: ApiTokenInput): Promise<{ token: string; item: ApiTokenDto }> {
    await dbConnect()
    const { token, prefixo, hash } = newTokenValue()
    const doc = new CompanyApiToken({
        companyId: new Types.ObjectId(ctx.companyId),
        nome: input.nome.trim(),
        prefixo,
        hash,
        entidades: [...new Set(input.entidades)],
    })
    doc.set("_auditContext", createAuditContext(ctx.auth.authId))
    await doc.save()
    await recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade: "TokenApiEntrada", entidadeId: String(doc._id), acao: "CRIAR", depois: { nome: doc.nome, prefixo: doc.prefixo, entidades: doc.entidades } })
    return { token, item: toDto(doc.toObject() as ICompanyApiToken & { createdAt?: Date }) }
}

export async function revokeApiToken(ctx: CompanyContext, tokenId: string): Promise<void> {
    await dbConnect()
    if (!Types.ObjectId.isValid(tokenId)) throw new DomainError(404, "Token não encontrado")
    const current = await CompanyApiToken.findOneAndUpdate(
        { _id: tokenId, companyId: ctx.companyId, revogadoEm: null },
        { $set: { revogadoEm: new Date() }, _auditContext: createAuditContext(ctx.auth.authId) },
    ).lean()
    if (!current) throw new DomainError(404, "Token não encontrado")
    await recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade: "TokenApiEntrada", entidadeId: tokenId, acao: "EXCLUIR", antes: { nome: current.nome, prefixo: current.prefixo } })
}

/** Token válido (não revogado) do `Authorization: Bearer crm_…`, ou `null`. */
export async function authenticateApiToken(authorization: string | null, now: Date = new Date()): Promise<InboundToken | null> {
    if (!authorization?.startsWith("Bearer ")) return null
    const raw = authorization.slice(7).trim()
    if (!raw.startsWith(TOKEN_PREFIX)) return null
    await dbConnect()
    const token = await CompanyApiToken.findOne({ hash: hashToken(raw), revogadoEm: null }).select("_id companyId companyIds prefixo entidades ultimoUsoEm").lean()
    if (!token) return null
    if (!token.ultimoUsoEm || now.getTime() - new Date(token.ultimoUsoEm).getTime() > LAST_USE_THROTTLE_MS) {
        await CompanyApiToken.updateOne({ _id: token._id }, { $set: { ultimoUsoEm: now } })
    }
    const companyIds = token.companyId ? [String(token.companyId)] : (token.companyIds ?? []).map(String)
    return { id: String(token._id), companyIds, sistema: !token.companyId, prefixo: token.prefixo, entidades: token.entidades as InboundEntity[] }
}
