import { AI_TRANSCRIPTION_MODELS, getAiProvider, isAiDedicatedTranscriptionProviderId, transcriptionModesOf, type AiModelDto, type AiProviderId, type AiTranscriptionMode } from "@/lib/ai/providers"

/** Modelo do seletor da transcrição, com o modo que ele usa (vem do grupo). */
export type TranscriptionModelOption = AiModelDto & { modo: AiTranscriptionMode }

/** Modelos da lista do provedor que não recebem áudio (imagem, vídeo, voz sintetizada, embeddings). */
const NOT_AUDIO_INPUT = /embedding|imagen|veo|tts|image|aqa/i

/**
 * Opções do seletor da transcrição (módulo PURO): primeiro os modelos de transcrição dedicados
 * (catálogo fixo), depois os modelos comuns que ouvem áudio (lista do provedor, só se ele ouve
 * áudio). Um id repetido fica só no grupo de transcrição.
 */
export function transcriptionModelOptions(provider: AiProviderId, providerModels: readonly AiModelDto[]): TranscriptionModelOption[] {
    const modes = transcriptionModesOf(getAiProvider(provider))
    const dedicated: TranscriptionModelOption[] = modes.includes("dedicado") && isAiDedicatedTranscriptionProviderId(provider) ? AI_TRANSCRIPTION_MODELS[provider].map((model) => ({ ...model, modo: "dedicado" })) : []
    if (!modes.includes("arquivo")) return dedicated
    const taken = new Set(dedicated.map((model) => model.id))
    const listening = providerModels.filter((model) => !taken.has(model.id) && !NOT_AUDIO_INPUT.test(model.id)).map((model): TranscriptionModelOption => ({ ...model, modo: "arquivo" }))
    return [...dedicated, ...listening]
}
