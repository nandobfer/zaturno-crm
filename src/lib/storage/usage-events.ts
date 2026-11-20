/**
 * Evento de tempo real "consumo do storage registrado" (módulo PURO, usado no servidor e na tela).
 * Publicado no canal privado GLOBAL da integração (`private-integration-storage_s3`), sem payload
 * de empresa; a aba Consumo recarrega o resumo pela API autenticada.
 */

export const STORAGE_USAGE_RECORDED_EVENT = "storage-usage-recorded"

/** Dias de retenção de `storage_usage_logs` (TTL do modelo). */
export const STORAGE_USAGE_RETENTION_DAYS = 180

/** Intervalo mínimo entre dois avisos de tempo real (logos e mídias geram URL a cada renderização). */
export const STORAGE_USAGE_PUBLISH_INTERVAL_MS = 10_000

/** Operações medidas: `gravacao` (upload e URL de upload) e `acesso` (leituras e URLs de leitura). */
export const STORAGE_OPERATIONS = ["upload", "upload_url", "read", "head", "download_url", "multipart", "delete"] as const
export type StorageOperation = (typeof STORAGE_OPERATIONS)[number]

export type StorageUsageCategory = "gravacao" | "acesso"

export const storageOperationCategory = (operation: StorageOperation): StorageUsageCategory =>
    operation === "upload" || operation === "upload_url" || operation === "multipart" || operation === "delete" ? "gravacao" : "acesso"
