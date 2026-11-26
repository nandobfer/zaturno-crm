import type { AiFeatureId } from "./constants"
import type { AssistantFeatureSettings, GarimpeiroFeatureSettings, ClassificadorAffinitiesFeatureSettings, ClassificadorFeatureSettings, ClassificadorTextFeatureSettings, KnowledgeReadingFeatureSettings, SalesAgentFeatureSettings, SummaryFeatureSettings, TranscriptionFeatureSettings } from "./schemas"

/** Configuração salva de cada uso de IA. */
export type AiFeatureSettingsOf<F extends AiFeatureId> = F extends "assistant"
    ? AssistantFeatureSettings
    : F extends "garimpeiro"
    ? GarimpeiroFeatureSettings
    : F extends "sales-agent"
    ? SalesAgentFeatureSettings
    : F extends "summary"
      ? SummaryFeatureSettings
      : F extends "transcription"
        ? TranscriptionFeatureSettings
        : F extends "knowledge-reading"
          ? KnowledgeReadingFeatureSettings
          : F extends "classificador"
            ? ClassificadorFeatureSettings
            : F extends "classificador-affinities"
              ? ClassificadorAffinitiesFeatureSettings
              : ClassificadorTextFeatureSettings

export interface AiFeatureAvailability {
    available: boolean
    /** Motivo em pt-BR quando indisponível. */
    reason: string | null
}

export interface AiFeatureDto<T> {
    settings: T
    isDefault: boolean
    availability: AiFeatureAvailability
    updatedAt: string | null
}

export type SalesAgentFeatureDto = AiFeatureDto<SalesAgentFeatureSettings>
export type SummaryFeatureDto = AiFeatureDto<SummaryFeatureSettings>
export type TranscriptionFeatureDto = AiFeatureDto<TranscriptionFeatureSettings>
export type KnowledgeReadingFeatureDto = AiFeatureDto<KnowledgeReadingFeatureSettings>

/** Memória exibida nas listas compactas (global, da empresa ou do contato). */
export interface MemoryDto {
    id: string
    texto: string
    resumo: string
    /** Só nas memórias do contato. */
    origem?: "agente" | "usuario"
    /** Contato da memória, na ficha do cliente com mais de um contato. */
    contato?: string | null
    autor: string | null
    criadaEm: string
    atualizadaEm: string
}

export interface MemoryMutationResult {
    memoria: MemoryDto
}
