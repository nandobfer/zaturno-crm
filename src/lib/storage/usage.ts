import { runAfterResponse } from "@/lib/after-response"
import { dbConnect } from "@/lib/db"
import { StorageUsageLog } from "@/lib/db/models/StorageUsageLog"
import { loggerFor } from "@/lib/logger"
import { integrationChannel, publishToChannels } from "@/lib/pusher/channels"
import { storageKeyInfo } from "./resources"
import { STORAGE_USAGE_PUBLISH_INTERVAL_MS, STORAGE_USAGE_RECORDED_EVENT, storageOperationCategory, type StorageOperation } from "./usage-events"

/**
 * Medição do storage (`storage_usage_logs`) — SOMENTE servidor. Chamada por `s3.ts` em cada
 * operação; grava depois da resposta (`runAfterResponse`) e nunca quebra o uso do storage.
 * Depois de gravar, avisa a aba Consumo (Pusher), no máximo uma vez a cada 10 s por instância.
 */

export interface StorageUsageRecord {
    operation: StorageOperation
    key: string
    audience?: "browser" | "server" | null
    ok: boolean
    error?: unknown
    /** Volume em bytes; `null`/ausente = desconhecido (ex.: download direto por URL assinada). */
    bytes?: number | null
    durationMs: number
}

let lastPublishedAt = 0

/** Só para testes: zera o limite de frequência do aviso de tempo real. */
export function resetStorageUsagePublishThrottle(): void {
    lastPublishedAt = 0
}

function errorText(error: unknown): string | null {
    if (error === undefined || error === null) return null
    const text = error instanceof Error ? `${error.name}: ${error.message}` : String(error)
    return text.slice(0, 300)
}

export async function saveStorageUsage(input: StorageUsageRecord): Promise<void> {
    const { companyId, resource } = storageKeyInfo(input.key)
    try {
        await dbConnect()
        await StorageUsageLog.create({
            companyId,
            resource,
            operation: input.operation,
            category: storageOperationCategory(input.operation),
            audience: input.audience ?? null,
            ok: input.ok,
            error: input.ok ? null : errorText(input.error),
            bytes: typeof input.bytes === "number" && Number.isFinite(input.bytes) && input.bytes >= 0 ? input.bytes : null,
            durationMs: input.durationMs,
        })
        const now = Date.now()
        if (now - lastPublishedAt >= STORAGE_USAGE_PUBLISH_INTERVAL_MS) {
            lastPublishedAt = now
            await publishToChannels([integrationChannel("storage_s3")], STORAGE_USAGE_RECORDED_EVENT, {})
        }
    } catch (error) {
        loggerFor({ module: "storage", ...(companyId ? { companyId } : {}) }).warn({ err: error instanceof Error ? error.message : error, resource, operation: input.operation }, "[storage] Falha ao registrar consumo")
    }
}

/** Registra sem atrasar quem usou o storage (grava depois da resposta). */
export function recordStorageUsage(input: StorageUsageRecord): void {
    runAfterResponse("storage.usage", () => saveStorageUsage(input))
}
