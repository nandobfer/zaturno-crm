import { getAiProviderStatuses as libProviderStatuses, listAiModels as libListAiModels, clearAiCatalogCache as libClearAiCatalogCache } from "@nandobfer/integracoes/modules/integrations/ia/ai/catalog"
import { getIntegration, isIntegrationConfigured, requireDefinition } from "@nandobfer/integracoes/server"
import { getAiProvider, type AiModelDto, type AiProviderId, type AiProviderStatusDto } from "./providers"
import { iaReady } from "./runtime"

/**
 * Catálogo dos provedores de IA para os agentes do CRM (SOMENTE servidor; ZC-75). Os modelos e a situação de cada
 * provedor vêm do módulo `/ia` da biblioteca (provedores fixos e customizados, cache curto por versão da integração);
 * o CRM acrescenta as capacidades que os agentes exigem (ferramentas, arquivos, áudio, transcrição).
 */

export function clearAiCatalogCache(): void {
    libClearAiCatalogCache()
}

export async function getAiProviderStatuses(): Promise<AiProviderStatusDto[]> {
    await iaReady()
    return (await libProviderStatuses()).map((status) => {
        const def = getAiProvider(status.id)
        return {
            supportsTextGeneration: def.supportsTextGeneration,
            supportsSampling: def.supportsSampling,
            supportsTools: def.supportsTools,
            supportsImage: def.supportsImage,
            supportsAudio: def.supportsAudio,
            supportsTranscription: def.supportsTranscription,
            supportsFiles: def.supportsFiles,
            variantLabel: def.variantLabel,
            ...status,
        }
    })
}

/** Configurado = os campos obrigatórios e a chave principal do chaveiro (sem consultar o provedor). */
export async function isAiProviderConfigured(providerId: AiProviderId): Promise<boolean> {
    await iaReady()
    const integrationId = getAiProvider(providerId).integrationId
    try {
        return isIntegrationConfigured(await requireDefinition(integrationId), await getIntegration(integrationId))
    } catch {
        // Provedor customizado removido: não está configurado.
        return false
    }
}

export async function listAiModels(providerId: AiProviderId, options: { fresh?: boolean; signal?: AbortSignal } = {}): Promise<AiModelDto[]> {
    await iaReady()
    return libListAiModels(providerId, options)
}
