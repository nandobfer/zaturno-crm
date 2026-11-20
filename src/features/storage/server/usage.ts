import type { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Company } from "@/lib/db/models/Company"
import { StorageUsageLog } from "@/lib/db/models/StorageUsageLog"
import { storageResourceLabel } from "@/lib/storage/resources"
import { usageCreatedAtFilter } from "@/features/integrations/usage-range"
import { storageCompanyLabel, type StorageUsageMetrics, type StorageUsageQuery, type StorageUsageRow, type StorageUsageSummary } from "../usage"

/** Grupo bruto da agregação (somas + quantos registros não informaram o volume). */
export interface StorageUsageRawGroup {
    _id: string | Types.ObjectId | null
    requests: number
    failedRequests: number
    writes: number
    reads: number
    bytesWritten: number
    bytesRead: number
    missingWriteBytes: number
    missingReadBytes: number
}

const SUM_KEYS = ["requests", "failedRequests", "writes", "reads", "bytesWritten", "bytesRead", "missingWriteBytes", "missingReadBytes"] as const

const isWrite = { $eq: ["$category", "gravacao"] }
const isRead = { $eq: ["$category", "acesso"] }
const hasBytes = { $ne: [{ $ifNull: ["$bytes", null] }, null] }
const when = (condition: unknown, value: unknown) => ({ $sum: { $cond: [condition, value, 0] } })

function groupStage(by: string) {
    return {
        $group: {
            _id: by,
            requests: { $sum: 1 },
            failedRequests: when({ $eq: ["$ok", false] }, 1),
            writes: when(isWrite, 1),
            reads: when(isRead, 1),
            bytesWritten: when({ $and: [isWrite, hasBytes] }, "$bytes"),
            bytesRead: when({ $and: [isRead, hasBytes] }, "$bytes"),
            missingWriteBytes: when({ $and: [isWrite, { $not: [hasBytes] }] }, 1),
            missingReadBytes: when({ $and: [isRead, { $not: [hasBytes] }] }, 1),
        },
    }
}

function toMetrics(group: Omit<StorageUsageRawGroup, "_id">): StorageUsageMetrics {
    // Volume desconhecido só quando NENHUMA operação daquele tipo informou o tamanho.
    const known = (sum: number, count: number, missing: number) => (count > 0 && missing === count ? null : sum)
    return {
        requests: group.requests,
        failedRequests: group.failedRequests,
        writes: group.writes,
        reads: group.reads,
        bytesWritten: known(group.bytesWritten, group.writes, group.missingWriteBytes),
        bytesRead: known(group.bytesRead, group.reads, group.missingReadBytes),
        missingWriteBytes: group.missingWriteBytes,
        missingReadBytes: group.missingReadBytes,
    }
}

function toRows(groups: readonly StorageUsageRawGroup[], label: (key: string | null) => string): StorageUsageRow[] {
    return [...groups]
        .sort((a, b) => b.requests - a.requests)
        .map((group) => {
            const key = group._id === null || group._id === undefined ? null : String(group._id)
            return { key, label: label(key), ...toMetrics(group) }
        })
}

/** Junta os grupos por recurso e por empresa e o total do período. */
export function summarizeStorageUsage(resources: readonly StorageUsageRawGroup[], companies: readonly StorageUsageRawGroup[], companyNames: ReadonlyMap<string, string>): StorageUsageSummary {
    const total = Object.fromEntries(SUM_KEYS.map((key) => [key, resources.reduce((sum, group) => sum + (group[key] ?? 0), 0)])) as Omit<StorageUsageRawGroup, "_id">
    return {
        total: toMetrics(total),
        resources: toRows(resources, storageResourceLabel),
        companies: toRows(companies, (id) => storageCompanyLabel(id, companyNames)),
    }
}

/** Nomes das empresas dos grupos (id → nome). */
export async function companyNamesOf(ids: readonly (string | Types.ObjectId | null | undefined)[]): Promise<Map<string, string>> {
    const known = ids.filter((id): id is string | Types.ObjectId => id !== null && id !== undefined)
    const rows = known.length ? await Company.find({ _id: { $in: known } }).select("_id nome").lean() : []
    return new Map(rows.map((row) => [String(row._id), row.nome]))
}

/** Consumo retido (180 dias) do storage no período: total, por recurso e por empresa. */
export async function getStorageUsage(query: StorageUsageQuery): Promise<StorageUsageSummary> {
    await dbConnect()
    const [facets] = await StorageUsageLog.aggregate<{ resources: StorageUsageRawGroup[]; companies: StorageUsageRawGroup[] }>([
        { $match: usageCreatedAtFilter(query) },
        { $project: { resource: 1, companyId: 1, category: 1, ok: 1, bytes: 1 } },
        { $facet: { resources: [groupStage("$resource")], companies: [groupStage("$companyId")] } },
    ])
    const resources = facets?.resources ?? []
    const companies = facets?.companies ?? []
    return summarizeStorageUsage(resources, companies, await companyNamesOf(companies.map((group) => group._id)))
}
