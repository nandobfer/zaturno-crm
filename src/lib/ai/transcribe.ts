import { loggerFor } from "@/lib/logger"
import { AiProviderError, describeAiError, keysExhaustedFrom } from "./errors"
import { classifyAiFailure, runWithAiFallback, type AiAttempt, type AiFailureKind } from "./fallback"
import { generateAi } from "./generate"
import { getAiProvider, isAiDedicatedTranscriptionProviderId, supportsTranscriptionMode, type AiProviderId, type AiTranscriptionMode } from "./providers"
import { missingCost } from "./pricing/compute"
import { TRANSCRIPTION_NO_PRICE_REASON } from "./pricing/types"
import { recordAiUsage } from "./usage"

/**
 * Transcrição de áudio (speech-to-text) pela Vercel AI SDK — SOMENTE servidor. Ponto único da
 * transcrição no CRM, no mesmo padrão de `generateAi`: tempo-limite, consumo registrado (sem
 * conteúdo), fallback de provedor/modelo (com o próprio `modo`) e mensagem do provedor nunca exposta crua.
 *
 * Fica no CRM porque o módulo `/ia` da biblioteca não transcreve (ZC-75); os clientes do Gemini e da OpenAI, com o
 * rodízio e a troca de chave do chaveiro, são os da biblioteca (`prepareTranscriptionModel`).
 */

export interface AiTranscriptionChoice {
    provider: AiProviderId
    model: string
    /** `dedicado` (modelo de transcrição, padrão) ou `arquivo` (modelo comum que ouve o arquivo). */
    mode?: AiTranscriptionMode
}

export interface AiTranscribeRequest extends AiTranscriptionChoice {
    audio: Uint8Array
    /** Tipo do arquivo (modo `arquivo`; padrão `audio/ogg`, o áudio de voz do WhatsApp). */
    mimeType?: string | null
    /** Idioma falado (BCP-47, padrão pt-BR). */
    language?: string
    /** Tempo-limite de cada tentativa (padrão 60 s): o fallback tem o próprio prazo. */
    timeoutMs?: number
    /** Provedores/modelos de reserva (cada um com o próprio modo), tentados em ordem quando o anterior falha no provedor. */
    fallbacks?: readonly AiTranscriptionChoice[] | null
    usage: { feature: string; companyId?: string | null }
}

export type AiTranscribeResult = { ok: true; text: string; durationMs: number } | { ok: false; error: string; failure?: AiFailureKind; durationMs: number }

const DEFAULT_TIMEOUT_MS = 60_000
const DEFAULT_AUDIO_MIME = "audio/ogg"

/** Instruções fixas do modo `arquivo`: só a fala, literal, sem comentários. */
export const TRANSCRIPTION_FILE_INSTRUCTIONS = `Você é um transcritor de áudio. Transcreva literalmente o que é falado no áudio, em português do Brasil.
Não resuma, não traduza, não corrija e não comente.
Responda somente com o texto transcrito, sem título, aspas ou explicações.
Se não houver fala no áudio, responda vazio.`

/** Limpa o que o modelo comum pode acrescentar: espaços, prefixo "Transcrição:" e aspas em volta do texto inteiro. */
export function cleanTranscript(text: string): string {
    let out = text.trim().replace(/^(?:aqui está a )?transcrição(?: do áudio)?\s*:\s*/i, "").trim()
    const quoted = /^(["“”'])([\s\S]*)(["“”'])$/.exec(out)
    if (quoted) out = quoted[2]!.trim()
    return out
}

/** Transcreve um áudio. Nunca lança: falhas viram `{ ok: false }`. */
export async function transcribeAi(request: AiTranscribeRequest): Promise<AiTranscribeResult> {
    let durationMs = 0
    const primary: AiTranscriptionChoice = { provider: request.provider, model: request.model, mode: request.mode }
    const result = await runWithAiFallback<string, AiTranscriptionChoice>(
        primary,
        request.fallbacks,
        async (choice, index) => {
            const attempt = await transcribeOnce(request, choice, index > 0)
            durationMs += attempt.durationMs
            return attempt
        },
        {
            onSwitch: ({ from, to, reason, index }) =>
                loggerFor({ module: "ai", feature: request.usage.feature, ...(request.usage.companyId ? { companyId: request.usage.companyId } : {}) }).warn(
                    { from: `${from.provider}/${from.model}`, to: `${to.provider}/${to.model}`, index, reason },
                    "[ai] Transcrição principal falhou: usando o provedor de reserva",
                ),
        },
    )
    return result.ok ? { ok: true, text: result.value, durationMs } : { ok: false, error: result.error, failure: result.failure, durationMs }
}

async function transcribeOnce(request: AiTranscribeRequest, choice: AiTranscriptionChoice, isFallback: boolean): Promise<AiAttempt<string> & { durationMs: number }> {
    if ((choice.mode ?? "dedicado") === "arquivo") return transcribeWithFile(request, choice, isFallback)
    const startedAt = Date.now()
    const log = loggerFor({ module: "ai", feature: request.usage.feature, ...(request.usage.companyId ? { companyId: request.usage.companyId } : {}) })
    if (!isAiDedicatedTranscriptionProviderId(choice.provider)) return { ok: false, error: `${getAiProvider(choice.provider).name} não transcreve áudio: escolha outro provedor`, failure: "provider", durationMs: 0 }
    // O rodízio pode trocar de chave na chamada: o `apiKeyId` é lido na hora de registrar o consumo.
    let prepared: { readonly apiKeyId: string | null } | null = null
    try {
        // Mesmo motivo do `generateAi`: SDK e clientes dos provedores só entram quando transcreve.
        const [{ experimental_transcribe: transcribe }, { prepareTranscriptionModel }] = await Promise.all([import("ai"), import("./model")])
        const model = await prepareTranscriptionModel(choice.provider, choice.model, request.language ?? "pt-BR")
        prepared = model
        const result = await transcribe({
            model: model.model,
            audio: request.audio,
            providerOptions: model.providerOptions,
            abortSignal: AbortSignal.timeout(request.timeoutMs ?? DEFAULT_TIMEOUT_MS),
            maxRetries: 0,
        })
        const durationMs = Date.now() - startedAt
        // Transcrição dedicada: nenhuma fonte de preço (models.dev, catálogos) traz o preço desses modelos (ZC-63).
        await recordAiUsage({
            feature: request.usage.feature,
            companyId: request.usage.companyId,
            provider: choice.provider,
            model: choice.model,
            apiKeyId: model.apiKeyId,
            fallback: isFallback,
            ok: true,
            error: null,
            durationMs,
            startedAt: new Date(startedAt),
            listCost: missingCost(TRANSCRIPTION_NO_PRICE_REASON),
        })
        return { ok: true, value: result.text.trim(), durationMs }
    } catch (error) {
        const durationMs = Date.now() - startedAt
        const message = error instanceof AiProviderError ? error.message : describeAiError(error)
        log.warn({ provider: choice.provider, model: choice.model, fallback: isFallback, err: error instanceof Error ? error.message : String(error) }, "[ai] Falha na transcrição")
        const exhausted = keysExhaustedFrom(error)
        const apiKeyId = exhausted ? exhausted.lastKeyId : (prepared?.apiKeyId ?? null)
        await recordAiUsage({ feature: request.usage.feature, companyId: request.usage.companyId, provider: choice.provider, model: choice.model, apiKeyId, fallback: isFallback, ok: false, error: message, durationMs, startedAt: new Date(startedAt) })
        return { ok: false, error: message, failure: classifyAiFailure(error), durationMs }
    }
}

/** Modo `arquivo`: o modelo comum ouve o áudio numa geração de texto (consumo registrado pelo `generateAi`). */
async function transcribeWithFile(request: AiTranscribeRequest, choice: AiTranscriptionChoice, isFallback: boolean): Promise<AiAttempt<string> & { durationMs: number }> {
    if (!supportsTranscriptionMode(choice.provider, "arquivo")) return { ok: false, error: `${getAiProvider(choice.provider).name} não ouve áudio: escolha um modelo de transcrição`, failure: "provider", durationMs: 0 }
    const result = await generateAi({
        provider: choice.provider,
        model: choice.model,
        variant: null,
        temperature: 0,
        instructions: TRANSCRIPTION_FILE_INSTRUCTIONS,
        messages: [
            {
                role: "user",
                content: [
                    { type: "text", text: "Transcreva este áudio." },
                    { type: "file", data: request.audio, mediaType: request.mimeType || DEFAULT_AUDIO_MIME },
                ],
            },
        ],
        timeoutMs: request.timeoutMs ?? DEFAULT_TIMEOUT_MS,
        maxRetries: 0,
        usage: request.usage,
        markFallback: isFallback,
    })
    if (!result.ok) return { ok: false, error: result.error, failure: result.failure, durationMs: result.durationMs }
    return { ok: true, value: cleanTranscript(result.text), durationMs: result.durationMs }
}
