import { dbConnect } from "@/lib/db"
import { listObjectsPage, type ListedObject } from "@/lib/storage/s3"
import { storageKeyInfo, storageResourceLabel } from "@/lib/storage/resources"
import { storageCompanyLabel, type StorageOccupancyMetrics, type StorageOccupancyRow, type StorageOccupancySummary } from "../usage"
import { companyNamesOf } from "./usage"

/** Limites da listagem: acima disso o resultado volta marcado como parcial. */
export const OCCUPANCY_MAX_OBJECTS = 100_000
export const OCCUPANCY_MAX_DURATION_MS = 20_000

export interface OccupancyGroups {
    total: StorageOccupancyMetrics
    resources: Map<string, StorageOccupancyMetrics>
    companies: Map<string | null, StorageOccupancyMetrics>
}

export const emptyOccupancyGroups = (): OccupancyGroups => ({ total: { objects: 0, bytes: 0 }, resources: new Map(), companies: new Map() })

function add<K>(map: Map<K, StorageOccupancyMetrics>, key: K, size: number) {
    const current = map.get(key) ?? { objects: 0, bytes: 0 }
    map.set(key, { objects: current.objects + 1, bytes: current.bytes + size })
}

/** Soma os objetos listados por recurso e por empresa (pela chave). */
export function addOccupancy(groups: OccupancyGroups, objects: readonly ListedObject[]): void {
    for (const object of objects) {
        const { companyId, resource } = storageKeyInfo(object.key)
        groups.total.objects += 1
        groups.total.bytes += object.size
        add(groups.resources, resource, object.size)
        add(groups.companies, companyId, object.size)
    }
}

function toRows<K extends string | null>(map: Map<K, StorageOccupancyMetrics>, label: (key: K) => string): StorageOccupancyRow[] {
    return [...map.entries()].map(([key, metrics]) => ({ key, label: label(key), ...metrics })).sort((a, b) => b.bytes - a.bytes)
}

export function summarizeOccupancy(groups: OccupancyGroups, companyNames: ReadonlyMap<string, string>, parcial: boolean, now: Date): StorageOccupancySummary {
    return {
        total: { ...groups.total },
        resources: toRows(groups.resources, storageResourceLabel),
        companies: toRows(groups.companies, (id) => storageCompanyLabel(id, companyNames)),
        parcial,
        calculadoEm: now.toISOString(),
    }
}

/**
 * Espaço ocupado agora: lista o bucket em páginas de 1.000 objetos e agrupa por recurso e por
 * empresa. Para em {@link OCCUPANCY_MAX_OBJECTS} objetos ou {@link OCCUPANCY_MAX_DURATION_MS} ms
 * (resultado `parcial`). A listagem não entra na medição de consumo.
 */
export async function getStorageOccupancy(clock: () => number = Date.now): Promise<StorageOccupancySummary> {
    const startedAt = clock()
    const groups = emptyOccupancyGroups()
    let token: string | null = null
    let parcial = false
    do {
        const page = await listObjectsPage(token)
        addOccupancy(groups, page.objects)
        token = page.nextToken
        if (token && (groups.total.objects >= OCCUPANCY_MAX_OBJECTS || clock() - startedAt >= OCCUPANCY_MAX_DURATION_MS)) {
            parcial = true
            break
        }
    } while (token)
    await dbConnect()
    return summarizeOccupancy(groups, await companyNamesOf([...groups.companies.keys()]), parcial, new Date(clock()))
}
