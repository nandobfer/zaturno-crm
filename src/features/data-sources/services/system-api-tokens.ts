import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Company } from "@/lib/db/models/Company"
import { CompanyApiToken, type ICompanyApiToken } from "@/lib/db/models/CompanyApiToken"
import { createAuditContext } from "@/lib/db/plugins/audit.plugin"
import { recordAudit } from "@/lib/audit/record"
import { DomainError } from "@/lib/auth/company-route"
import { publishCompanyEvent } from "@/lib/pusher/channels"
import { DATA_SOURCES_EVENT } from "../constants"
import type { InboundEntity, SystemApiTokenInput, SystemApiTokenUpdate } from "../schemas"
import type { SystemApiTokenDto, SystemApiTokensDto } from "../types"
import { newTokenValue } from "./api-tokens"

/**
 * Tokens do SISTEMA da API de entrada (Administração › Integrações › API do CRM;
 * `integrations.crm_api.tokens`): um sistema central (ex.: ERP do grupo) envia para VÁRIAS empresas
 * com um token só. As empresas são escolhidas uma a uma — nunca "todas": empresa nova não entra
 * sozinha. A URL (`/api/entrada/v1/{slug}/…`) diz a empresa; as regras de cada uma valem igual (a
 * fonte da entidade precisa ser a API de entrada). Cada empresa vê, só para leitura, os tokens do
 * sistema que a alcançam (aba Fontes de dados).
 */

type Actor = { userId: string; authId: string }
type TokenRow = ICompanyApiToken & { createdAt?: Date }

const notFound = () => new DomainError(404, "Token não encontrado")

async function companiesById(ids: string[]): Promise<Map<string, { id: string; nome: string; slug: string }>> {
    const rows = ids.length ? await Company.find({ _id: { $in: ids.map((id) => new Types.ObjectId(id)) } }).select("_id nome slug").lean() : []
    return new Map(rows.map((row) => [String(row._id), { id: String(row._id), nome: row.nome, slug: row.slug }]))
}

/** Todas as empresas pedidas precisam existir (422 com as que faltam, nada é gravado). */
async function assertCompanies(ids: string[]): Promise<void> {
    const found = await companiesById(ids)
    if (found.size !== ids.length) throw new DomainError(422, "Empresa não encontrada: revise as empresas escolhidas", "COMPANY_NOT_FOUND")
}

function toDto(token: TokenRow, companies: Map<string, { id: string; nome: string; slug: string }>): SystemApiTokenDto {
    return {
        id: String(token._id),
        nome: token.nome,
        prefixo: token.prefixo,
        entidades: token.entidades as InboundEntity[],
        criadoEm: new Date(token.createdAt ?? Date.now()).toISOString(),
        ultimoUsoEm: token.ultimoUsoEm ? new Date(token.ultimoUsoEm).toISOString() : null,
        empresas: (token.companyIds ?? []).map((id) => companies.get(String(id))).filter((company) => company !== undefined).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")),
    }
}

/** Avisa as empresas afetadas: a aba Fontes de dados delas mostra o token do sistema. */
async function notify(companyIds: Iterable<string>) {
    for (const companyId of new Set(companyIds)) await publishCompanyEvent({ companyId, filialId: null, event: DATA_SOURCES_EVENT, payload: { tokens: true } })
}

/** Tokens do sistema ativos e as empresas ativas que podem ser escolhidas (sem exigir `companies.view`). */
export async function listSystemApiTokens(): Promise<SystemApiTokensDto> {
    await dbConnect()
    const [rows, active] = await Promise.all([
        CompanyApiToken.find({ companyId: null, revogadoEm: null }).sort({ createdAt: -1 }).lean() as Promise<TokenRow[]>,
        Company.find({ ativa: true }).sort({ nome: 1 }).select("_id nome slug").lean(),
    ])
    const companies = await companiesById([...new Set(rows.flatMap((row) => (row.companyIds ?? []).map(String)))])
    return { tokens: rows.map((row) => toDto(row, companies)), empresas: active.map((row) => ({ id: String(row._id), nome: row.nome, slug: row.slug })) }
}

/** Gera um token do sistema; o valor (`token`) só existe nesta resposta. */
export async function createSystemApiToken(actor: Actor, input: SystemApiTokenInput): Promise<{ token: string; item: SystemApiTokenDto }> {
    await dbConnect()
    const empresas = [...new Set(input.empresas)]
    await assertCompanies(empresas)
    const { token, prefixo, hash } = newTokenValue(true)
    const doc = new CompanyApiToken({ companyId: null, companyIds: empresas.map((id) => new Types.ObjectId(id)), nome: input.nome.trim(), prefixo, hash, entidades: [...new Set(input.entidades)] })
    doc.set("_auditContext", createAuditContext(actor.authId))
    await doc.save()
    await recordAudit({ userId: actor.userId, authId: actor.authId, entidade: "TokenApiEntrada", entidadeId: String(doc._id), acao: "CRIAR", depois: { sistema: true, nome: doc.nome, prefixo, entidades: doc.entidades, empresas } })
    await notify(empresas)
    return { token, item: toDto(doc.toObject() as TokenRow, await companiesById(empresas)) }
}

/** Inclui/retira empresas e muda o que pode enviar; o valor do token continua o mesmo. */
export async function updateSystemApiToken(actor: Actor, tokenId: string, input: SystemApiTokenUpdate): Promise<SystemApiTokenDto> {
    await dbConnect()
    if (!Types.ObjectId.isValid(tokenId)) throw notFound()
    const current = (await CompanyApiToken.findOne({ _id: tokenId, companyId: null, revogadoEm: null }).lean()) as TokenRow | null
    if (!current) throw notFound()
    const empresas = [...new Set(input.empresas)]
    await assertCompanies(empresas)
    const entidades = [...new Set(input.entidades)]
    await CompanyApiToken.updateOne(
        { _id: current._id },
        { $set: { companyIds: empresas.map((id) => new Types.ObjectId(id)), entidades }, _auditContext: createAuditContext(actor.authId) },
    )
    const antes = (current.companyIds ?? []).map(String)
    await recordAudit({
        userId: actor.userId,
        authId: actor.authId,
        entidade: "TokenApiEntrada",
        entidadeId: tokenId,
        acao: "ATUALIZAR",
        antes: { empresas: antes, entidades: current.entidades },
        depois: { empresas, entidades },
    })
    await notify([...antes, ...empresas])
    return toDto({ ...current, companyIds: empresas.map((id) => new Types.ObjectId(id)), entidades }, await companiesById(empresas))
}

export async function revokeSystemApiToken(actor: Actor, tokenId: string): Promise<void> {
    await dbConnect()
    if (!Types.ObjectId.isValid(tokenId)) throw notFound()
    const current = await CompanyApiToken.findOneAndUpdate(
        { _id: tokenId, companyId: null, revogadoEm: null },
        { $set: { revogadoEm: new Date() }, _auditContext: createAuditContext(actor.authId) },
    ).lean()
    if (!current) throw notFound()
    const empresas = (current.companyIds ?? []).map(String)
    await recordAudit({ userId: actor.userId, authId: actor.authId, entidade: "TokenApiEntrada", entidadeId: tokenId, acao: "EXCLUIR", antes: { sistema: true, nome: current.nome, prefixo: current.prefixo, empresas } })
    await notify(empresas)
}
