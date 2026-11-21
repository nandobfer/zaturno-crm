/** DTOs da integração Engramind (sem segredos: só se cada token existe). */

export type BootstrapStepStatus = "ok" | "skipped" | "warn" | "error" | "pending"

export interface BootstrapStepDto {
    id: string
    label: string
    status: BootstrapStepStatus
    message: string
    at: string
}

export interface BootstrapDto {
    ok: boolean
    ranAt: string
    steps: BootstrapStepDto[]
}

export interface PendingWriteDto {
    id: string
    channel: string
    op: "upsert" | "update" | "archive"
    error: string | null
    failed: boolean
    attempts: number
}

export interface EngramindConnectionDto {
    configured: boolean
    webhookUrl: string | null
    bootstrap: BootstrapDto | null
    agentTokenConfigured: boolean
    webhookSecretConfigured: boolean
    memoryContext: { unavailable: boolean; since: string | null; lastOkAt: string | null; reason: string | null }
    pending: { total: number; lastRunAt: string | null; failures: PendingWriteDto[] }
}
