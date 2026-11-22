import { createHash, randomBytes } from "node:crypto"
import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { PersonalApiToken, type IPersonalApiToken } from "@/lib/db/models/PersonalApiToken"
import { createAuditContext } from "@/lib/db/plugins/audit.plugin"
import { recordAudit } from "@/lib/audit/record"
import { DomainError } from "@/lib/auth/company-route"
import type { AuthContext } from "@/lib/auth/context"
import {
    PERSONAL_TOKEN_LAST_USE_THROTTLE_MS,
    PERSONAL_TOKEN_MAX_ACTIVE,
    PERSONAL_TOKEN_PREFIX,
    PERSONAL_TOKEN_VISIBLE_LENGTH,
    type McpDomain,
    type PersonalTokenAccess,
    type PersonalTokenExpiration,
} from "../constants"
import type { PersonalTokenData } from "../schemas"
import type { CreatedPersonalApiToken, PersonalApiTokenDto } from "../types"

/**
 * Tokens pessoais do MCP (ZC-19): gerar (o valor aparece uma vez), listar (só prefixo e metadados), revogar e
 * autenticar. Hash SHA-256 no banco; o valor e o hash nunca vão para auditoria, log nem resposta de listagem.
 * Sempre do usuário REAL (também no "visualizar como", que não gera nem revoga).
 */

export const AUDIT_ENTITY_PERSONAL_TOKEN = "TokenPessoal"

const DAY_MS = 24 * 60 * 60_000

export const hashPersonalToken = (token: string) => createHash("sha256").update(token).digest("hex")

/** Valor novo (`ztn_…`), o prefixo visível e o hash que vai para o banco. */
export function newPersonalTokenValue(): { token: string; prefixo: string; hash: string } {
    const token = `${PERSONAL_TOKEN_PREFIX}${randomBytes(32).toString("base64url")}`
    return { token, prefixo: token.slice(0, PERSONAL_TOKEN_VISIBLE_LENGTH), hash: hashPersonalToken(token) }
}

export function expirationDate(expiracao: PersonalTokenExpiration, now: Date = new Date()): Date | null {
    return expiracao === "nunca" ? null : new Date(now.getTime() + Number(expiracao) * DAY_MS)
}

type TokenRow = IPersonalApiToken & { createdAt?: Date }

export function toPersonalTokenDto(token: TokenRow): PersonalApiTokenDto {
    return {
        id: String(token._id),
        nome: token.nome,
        prefixo: token.prefixo,
        acesso: token.acesso as PersonalTokenAccess,
        dominios: (token.dominios ?? []) as McpDomain[],
        criadoEm: new Date(token.createdAt ?? Date.now()).toISOString(),
        ultimoUsoEm: token.ultimoUsoEm ? new Date(token.ultimoUsoEm).toISOString() : null,
        expiraEm: token.expiraEm ? new Date(token.expiraEm).toISOString() : null,
    }
}

/** Tokens vigentes (não revogados nem expirados) do usuário. */
function activeFilter(userId: string, now: Date) {
    return { userId: new Types.ObjectId(userId), revogadoEm: null, $or: [{ expiraEm: null }, { expiraEm: { $gt: now } }] }
}

const auditSnapshot = (token: { nome: string; prefixo: string; acesso: string; dominios?: string[]; expiraEm?: Date | null }) => ({
    nome: token.nome,
    prefixo: token.prefixo,
    acesso: token.acesso,
    dominios: token.dominios ?? [],
    expiraEm: token.expiraEm ? new Date(token.expiraEm).toISOString() : null,
})

/** Usuário dono dos tokens: o REAL (dados pessoais nunca são simulados). */
const ownerOf = (auth: AuthContext) => auth.real ?? auth

export async function listPersonalTokens(auth: AuthContext, now: Date = new Date()): Promise<PersonalApiTokenDto[]> {
    await dbConnect()
    const owner = ownerOf(auth)
    const rows = await PersonalApiToken.find(activeFilter(owner.userId, now)).sort({ createdAt: -1 }).lean()
    return (rows as TokenRow[]).map(toPersonalTokenDto)
}

async function revokeOwned(owner: AuthContext, tokenId: string, now: Date): Promise<TokenRow> {
    if (!Types.ObjectId.isValid(tokenId)) throw new DomainError(404, "Token não encontrado")
    const current = await PersonalApiToken.findOneAndUpdate(
        { _id: tokenId, userId: new Types.ObjectId(owner.userId), revogadoEm: null },
        { $set: { revogadoEm: now }, _auditContext: createAuditContext(owner.authId) },
    ).lean()
    if (!current) throw new DomainError(404, "Token não encontrado")
    await recordAudit({ userId: owner.userId, authId: owner.authId, entidade: AUDIT_ENTITY_PERSONAL_TOKEN, entidadeId: tokenId, acao: "EXCLUIR", antes: auditSnapshot(current) })
    return current as TokenRow
}

/** Gera um token; o valor (`token`) só existe nesta resposta. Com `substituiTokenId`, revoga o antigo ("Gerar outro"). */
export async function createPersonalToken(auth: AuthContext, input: PersonalTokenData, now: Date = new Date()): Promise<CreatedPersonalApiToken> {
    await dbConnect()
    const owner = ownerOf(auth)
    if (input.substituiTokenId) {
        const exists = await PersonalApiToken.exists({ _id: input.substituiTokenId, userId: new Types.ObjectId(owner.userId), revogadoEm: null })
        if (!exists) throw new DomainError(404, "Token não encontrado")
    } else {
        const active = await PersonalApiToken.countDocuments(activeFilter(owner.userId, now))
        if (active >= PERSONAL_TOKEN_MAX_ACTIVE) {
            throw new DomainError(409, `Você já tem ${PERSONAL_TOKEN_MAX_ACTIVE} tokens ativos. Revogue um que não usa mais para gerar outro.`, "TOKEN_LIMIT")
        }
    }
    const { token, prefixo, hash } = newPersonalTokenValue()
    const doc = new PersonalApiToken({
        userId: new Types.ObjectId(owner.userId),
        authId: owner.authId,
        nome: input.nome.trim(),
        prefixo,
        hash,
        acesso: input.acesso,
        dominios: [...new Set(input.dominios ?? [])],
        expiraEm: expirationDate(input.expiracao, now),
    })
    doc.set("_auditContext", createAuditContext(owner.authId))
    await doc.save()
    await recordAudit({ userId: owner.userId, authId: owner.authId, entidade: AUDIT_ENTITY_PERSONAL_TOKEN, entidadeId: String(doc._id), acao: "CRIAR", depois: auditSnapshot(doc) })
    if (input.substituiTokenId) await revokeOwned(owner, input.substituiTokenId, now)
    return { token, item: toPersonalTokenDto(doc.toObject() as TokenRow) }
}

export async function revokePersonalToken(auth: AuthContext, tokenId: string, now: Date = new Date()): Promise<void> {
    await dbConnect()
    await revokeOwned(ownerOf(auth), tokenId, now)
}

export interface AuthenticatedPersonalToken {
    id: string
    userId: string
    authId: string
    prefixo: string
    acesso: PersonalTokenAccess
    dominios: McpDomain[]
}

export type PersonalTokenAuthentication =
    | { status: "ok"; token: AuthenticatedPersonalToken }
    | { status: "invalid" }
    | { status: "revoked" }
    | { status: "expired" }

/** Token do `Authorization: Bearer ztn_…`. Distingue inválido (401) de revogado/expirado (403). */
export async function authenticatePersonalToken(authorization: string | null, now: Date = new Date()): Promise<PersonalTokenAuthentication> {
    if (!authorization?.startsWith("Bearer ")) return { status: "invalid" }
    const raw = authorization.slice(7).trim()
    if (!raw.startsWith(PERSONAL_TOKEN_PREFIX)) return { status: "invalid" }
    await dbConnect()
    const token = await PersonalApiToken.findOne({ hash: hashPersonalToken(raw) })
        .select("_id userId authId prefixo acesso dominios expiraEm ultimoUsoEm revogadoEm")
        .lean()
    if (!token) return { status: "invalid" }
    if (token.revogadoEm) return { status: "revoked" }
    if (token.expiraEm && new Date(token.expiraEm).getTime() <= now.getTime()) return { status: "expired" }
    if (!token.ultimoUsoEm || now.getTime() - new Date(token.ultimoUsoEm).getTime() > PERSONAL_TOKEN_LAST_USE_THROTTLE_MS) {
        await PersonalApiToken.updateOne({ _id: token._id }, { $set: { ultimoUsoEm: now } })
    }
    return {
        status: "ok",
        token: {
            id: String(token._id),
            userId: String(token.userId),
            authId: token.authId,
            prefixo: token.prefixo,
            acesso: token.acesso as PersonalTokenAccess,
            dominios: (token.dominios ?? []) as McpDomain[],
        },
    }
}
