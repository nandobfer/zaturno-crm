import type { TranscriptionModel } from "ai"
import type { PreparedModel } from "@nandobfer/integracoes/ia/server"
import type { AiDedicatedTranscriptionProviderId, AiProviderId } from "./providers"
import { iaReady } from "./runtime"

export type { PreparedModel }

/**
 * Usuário final da IA no Zaturno (ZC-84): a empresa. O mesmo id para qualquer agente ou feature, normalizado para a
 * mesma empresa nunca gerar dois identificadores; sem empresa, `undefined` (a biblioteca usa o id de reserva do provedor).
 */
export function aiEndUserOf(companyId: string | null | undefined): string | undefined {
    const id = companyId?.trim().toLowerCase()
    return id ? id : undefined
}

/**
 * Modelo da AI SDK pronto para o provedor escolhido — SOMENTE servidor. É o `prepareModel` do módulo `/ia` da biblioteca
 * (ZC-75): cliente do provedor, rodízio e troca de chave do chaveiro, raciocínio por variante e o medidor do custo
 * informado (`takeStepCost`). Ponto único usado pela geração e pelo turno do Agente Assistente; a biblioteca entra sob
 * demanda (importá-la no topo pesa em todo módulo que alcança a geração).
 *
 * `endUser` (ZC-84) é o id cru do usuário final (`aiEndUserOf`, a empresa): a biblioteca envia só o SHA-256 dele, e só aos
 * provedores customizados com o identificador ligado. Ausente, a chave nem vai e vale o id de reserva do provedor.
 *
 * `session` é o id estável da conversa: a biblioteca o envia ao Command Code (`CommandCode-Session-Id`) e ao OpenCode Go
 * (`x-opencode-session`), que o exigem e o usam no cache de prompt. Ausente, cada geração ganha um id novo.
 */
export async function prepareLanguageModel(provider: AiProviderId, model: string, variant: string | null | undefined, signal?: AbortSignal, endUser?: string | null, session?: string | null): Promise<PreparedModel> {
    await iaReady()
    const { prepareModel } = await import("@nandobfer/integracoes/ia/server")
    return prepareModel({ provider, model, variant, signal, ...(endUser ? { endUser } : {}), ...(session ? { session } : {}) })
}

export interface PreparedTranscriptionModel {
    model: TranscriptionModel
    providerOptions: Record<string, Record<string, string | string[]>>
    /** Chave que respondeu por último (getter): leia no momento de registrar o consumo. */
    readonly apiKeyId: string | null
}

/**
 * Modelo de transcrição (speech-to-text) da AI SDK, com as opções do idioma por provedor. O módulo `/ia` não transcreve;
 * os clientes do Gemini e da OpenAI (com o chaveiro) são os dele.
 */
export async function prepareTranscriptionModel(providerId: AiDedicatedTranscriptionProviderId, modelId: string, language: string): Promise<PreparedTranscriptionModel> {
    await iaReady()
    if (providerId === "gemini") {
        const { createGeminiProvider } = await import("@nandobfer/integracoes/modules/integrations/ia/ai/gemini")
        const { provider, currentKeyId } = await createGeminiProvider()
        return {
            model: provider.transcription(modelId),
            providerOptions: { google: { languageCodes: [language] } },
            get apiKeyId() {
                return currentKeyId()
            },
        }
    }
    const { createOpenaiProvider } = await import("@nandobfer/integracoes/modules/integrations/ia/ai/openai")
    const { provider, currentKeyId } = await createOpenaiProvider()
    return {
        model: provider.transcription(modelId),
        providerOptions: { openai: { language: language.split("-")[0]! } },
        get apiKeyId() {
            return currentKeyId()
        },
    }
}
