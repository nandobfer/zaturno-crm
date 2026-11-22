import { Types } from "mongoose"
import { AuditLog } from "@/lib/db/models/AuditLog"
import { Company } from "@/lib/db/models/Company"
import { User } from "@/lib/db/models/User"
import { AUDIT_GLOBAL_COMPANY, type AuditLogQuery } from "../schemas"
import type { AuditLogDto, AuditLogPage, AuditOriginDto } from "../types"

/** Converte os filtros validados na consulta Mongo (OR dentro de cada filtro, AND entre eles). */
export function buildAuditLogFilter(query: AuditLogQuery): Record<string, unknown> {
    const filter: Record<string, unknown> = {}
    if (query.de || query.ate) {
        filter.timestamp = { ...(query.de ? { $gte: query.de } : {}), ...(query.ate ? { $lte: query.ate } : {}) }
    }
    if (query.usuarios?.length) filter.userId = { $in: query.usuarios }
    if (query.acao?.length) filter.acao = { $in: query.acao }
    if (query.entidade?.length) filter.entidade = { $in: query.entidade }
    if (query.empresa?.length) {
        const values = query.empresa.map((value) => (value === AUDIT_GLOBAL_COMPANY ? null : new Types.ObjectId(value)))
        filter.companyId = { $in: values }
    }
    if (query.origem) filter["origem.canal"] = query.origem
    return filter
}

/** Origem exibida na tela, por lista de campos permitidos (o id do token não sai). */
export function toAuditOriginDto(origem: unknown): AuditOriginDto | null {
    if (!origem || typeof origem !== "object") return null
    const value = origem as Record<string, unknown>
    const ferramenta = typeof value.ferramenta === "string" ? value.ferramenta : null
    if (value.canal === "assistente") return { canal: "assistente", ferramenta }
    if (value.canal !== "mcp") return null
    return { canal: "mcp", tokenPrefixo: typeof value.tokenPrefixo === "string" ? value.tokenPrefixo : "", ferramenta }
}

interface AuditLogRow {
    _id: unknown
    companyId?: unknown
    userId: string
    entidade: string
    entidadeId: string
    acao: string
    timestamp: Date
    dadosAnteriores?: Record<string, unknown>
    dadosNovos?: Record<string, unknown>
    origem?: unknown
}

async function nameMap(ids: string[], load: (ids: string[]) => Promise<Array<{ _id: unknown; nome?: string }>>) {
    const valid = [...new Set(ids)].filter((id) => Types.ObjectId.isValid(id))
    if (!valid.length) return new Map<string, string>()
    const rows = await load(valid)
    return new Map(rows.map((row) => [String(row._id), row.nome ?? ""]))
}

/** Lista paginada da trilha global de auditoria, do mais recente para o mais antigo. */
export async function listAuditLogs(query: AuditLogQuery): Promise<AuditLogPage> {
    const filter = buildAuditLogFilter(query)
    const [rows, total] = await Promise.all([
        AuditLog.find(filter)
            .sort({ timestamp: -1 })
            .skip((query.page - 1) * query.limit)
            .limit(query.limit)
            .lean<AuditLogRow[]>(),
        AuditLog.countDocuments(filter),
    ])

    const [users, companies] = await Promise.all([
        nameMap(rows.map((row) => row.userId), (ids) => User.find({ _id: { $in: ids } }, { nome: 1 }).lean()),
        nameMap(
            rows.flatMap((row) => (row.companyId ? [String(row.companyId)] : [])),
            (ids) => Company.find({ _id: { $in: ids } }, { nome: 1 }).lean(),
        ),
    ])

    const items: AuditLogDto[] = rows.map((row) => {
        const companyId = row.companyId ? String(row.companyId) : null
        return {
            id: String(row._id),
            acao: row.acao,
            entidade: row.entidade,
            entidadeId: row.entidadeId,
            userId: row.userId,
            usuarioNome: users.get(row.userId) ?? null,
            companyId,
            empresaNome: companyId ? (companies.get(companyId) ?? null) : null,
            timestamp: new Date(row.timestamp).toISOString(),
            dadosAnteriores: row.dadosAnteriores,
            dadosNovos: row.dadosNovos,
            origem: toAuditOriginDto(row.origem),
        }
    })
    return { items, total, page: query.page, limit: query.limit }
}
