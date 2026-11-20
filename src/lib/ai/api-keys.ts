import { getIntegration } from "@/lib/integrations/config"
import { AiProviderError } from "./errors"
import { getAiProvider, type AiProviderId } from "./providers"

/**
 * Chave de API efetiva de um provedor de IA (SOMENTE servidor): a chave **em uso** do chaveiro ou,
 * com o chaveiro vazio, a do `.env` legado. O `apiKeyId` (null quando vem do `.env`) atribui o
 * consumo à chave usada.
 */
export interface AiProviderKey {
    apiKey: string
    apiKeyId: string | null
}

export async function getAiProviderKey(providerId: AiProviderId): Promise<AiProviderKey | null> {
    const resolved = await getIntegration(getAiProvider(providerId).integrationId)
    const apiKey = (resolved.values as { apiKey?: string }).apiKey?.trim()
    return apiKey ? { apiKey, apiKeyId: resolved.activeApiKeyId } : null
}

/** Chave efetiva ou erro acionável em pt-BR (provedor sem chave = não configurado). */
export async function requireAiProviderKey(providerId: AiProviderId): Promise<AiProviderKey> {
    const key = await getAiProviderKey(providerId)
    if (!key) {
        const name = getAiProvider(providerId).name
        throw new AiProviderError(`${name} sem chave de API em uso: cadastre e escolha uma chave em Integrações › Inteligência artificial › ${name}`)
    }
    return key
}
