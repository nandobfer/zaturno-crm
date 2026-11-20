import { dbConnect } from "@/lib/db"
import { IntegrationStatus, type IIntegrationStatus } from "@/lib/db/models/IntegrationStatus"
import { getIntegrationDef } from "@/lib/integrations/catalog"
import { getIntegration } from "@/lib/integrations/config"
import { listProviderModels } from "./provider-clients"
import { AI_PROVIDERS, getAiProvider, type AiModelDto, type AiProviderId, type AiProviderStatusDto } from "./providers"

/**
 * Catálogo dos provedores de IA (SOMENTE servidor): situação de cada provedor e modelos
 * disponíveis, com cache curto por configuração (`version` da integração).
 */

const CACHE_MS = 2 * 60_000
const cache = new Map<string, { at: number; value: AiModelDto[] }>()

export function clearAiCatalogCache(): void {
    cache.clear()
}

/** Configurado = todos os campos obrigatórios (públicos e segredos) preenchidos. */
async function isConfigured(providerId: AiProviderId): Promise<boolean> {
    const def = getIntegrationDef(getAiProvider(providerId).integrationId)
    const resolved = await getIntegration(def.id)
    const values = resolved.values as Record<string, unknown>
    const filled = (key: string) => typeof values[key] === "string" && String(values[key]).trim() !== ""
    return def.publicFields.filter((field) => field.required).every((field) => filled(field.key)) && def.secretFields.filter((field) => field.required).every((field) => filled(field.key))
}

export async function getAiProviderStatuses(): Promise<AiProviderStatusDto[]> {
    await dbConnect()
    const statuses = (await IntegrationStatus.find({ integrationId: { $in: AI_PROVIDERS.map((p) => p.integrationId) } }).lean()) as IIntegrationStatus[]
    return Promise.all(
        AI_PROVIDERS.map(async (provider) => {
            const configured = await isConfigured(provider.id)
            const status = statuses.find((item) => item.integrationId === provider.integrationId)?.status
            return {
                id: provider.id,
                integrationId: provider.integrationId,
                name: provider.name,
                configured,
                connected: configured && (status === "ok" || status === "warn"),
                supportsTextGeneration: provider.supportsTextGeneration,
                supportsTools: provider.supportsTools,
                supportsImage: provider.supportsImage,
                supportsAudio: provider.supportsAudio,
                supportsTranscription: provider.supportsTranscription,
                supportsFiles: provider.supportsFiles,
                supportsSampling: provider.supportsSampling,
                variantLabel: provider.variantLabel,
            }
        }),
    )
}

export async function isAiProviderConfigured(providerId: AiProviderId): Promise<boolean> {
    return isConfigured(providerId)
}

export async function listAiModels(providerId: AiProviderId, options: { fresh?: boolean; signal?: AbortSignal } = {}): Promise<AiModelDto[]> {
    const { version } = await getIntegration(getAiProvider(providerId).integrationId)
    const key = `${providerId}:${version}`
    const hit = cache.get(key)
    if (!options.fresh && hit && Date.now() - hit.at < CACHE_MS) return hit.value
    const value = await listProviderModels(providerId, options.signal)
    cache.set(key, { at: Date.now(), value })
    return value
}
