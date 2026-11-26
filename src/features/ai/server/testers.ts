import { getAiProviderKeyPool, type AiProviderKey } from "@/lib/ai/api-keys"
import { clearAiCatalogCache, listAiModels } from "@/lib/ai/catalog"
import { AiProviderError } from "@/lib/ai/errors"
import { AI_PROVIDERS, type AiProviderId } from "@/lib/ai/providers"
import { fail, warnResult, type IntegrationTester, type TestEmit } from "@/features/integrations/testers/types"
import { AI_FEATURE_IDS, AI_FEATURE_LABELS } from "../constants"
import { getAiFeature } from "./settings"

/**
 * Conferência de UMA chave, sem rodízio. Os catálogos públicos (Go, Command Code, Gateway) não provam a
 * chave: confere pelo pedido sem custo de cada provedor; os demais listam os modelos com ela.
 */
async function checkKey(providerId: AiProviderId, signal: AbortSignal | undefined, key: AiProviderKey): Promise<void> {
    if (providerId === "opencode-go") return (await import("@/lib/ai/opencode-go")).verifyOpencodeGoKey(signal, key)
    if (providerId === "command-code") return (await import("@/lib/ai/command-code")).verifyCommandCodeKey(signal, key)
    if (providerId === "vercel-gateway") return (await import("@/lib/ai/vercel-gateway")).verifyVercelGatewayKey(signal, key)
    await (await import("@/lib/ai/provider-clients")).listProviderModels(providerId, signal, key)
}

/**
 * Com mais de uma chave em uso, confere cada uma (porte do Opex): a chave quebrada aparece no status do
 * provedor, mesmo com o rodízio cobrindo a falha. Devolve o aviso (ou `null` se todas foram aceitas).
 */
export async function checkEachKey(providerId: AiProviderId, emit: TestEmit, signal?: AbortSignal): Promise<string | null> {
    const pool = await getAiProviderKeyPool(providerId)
    if (pool.length < 2) return null
    const failures: string[] = []
    for (const key of pool) {
        emit("step", `Conferindo a chave “${key.name}”`)
        try {
            await checkKey(providerId, signal, key)
            emit("success", `Chave “${key.name}” aceita`)
        } catch (error) {
            const message = error instanceof AiProviderError ? error.message : "falha ao conferir"
            failures.push(`“${key.name}” (${message})`)
            emit("error", `Chave “${key.name}”: ${message}`)
        }
    }
    if (failures.length === 0) return null
    return `${pool.length - failures.length} de ${pool.length} chaves aceitas; falhou: ${failures.join(", ")}`
}

/** Teste de um provedor: lista os modelos com o rodízio das chaves em uso e confere cada chave. */
function providerTester(providerId: AiProviderId): IntegrationTester {
    return async ({ emit, signal }) => {
        const name = AI_PROVIDERS.find((provider) => provider.id === providerId)!.name
        emit("step", `Listando os modelos do ${name}`)
        clearAiCatalogCache()
        try {
            // As listas de modelos do Go e do Command Code são públicas e não provam a chave: confere a chave antes.
            if (providerId === "opencode-go") {
                const { verifyOpencodeGoKey } = await import("@/lib/ai/opencode-go")
                await verifyOpencodeGoKey(signal)
                emit("success", "Chave aceita pelo OpenCode Go")
            }
            if (providerId === "command-code") {
                const { verifyCommandCodeKey } = await import("@/lib/ai/command-code")
                await verifyCommandCodeKey(signal)
                emit("success", "Chave aceita pelo Command Code")
            }
            // A lista do Gateway também é pública: a chave é conferida pelos créditos da conta (sem gastar).
            if (providerId === "vercel-gateway") {
                const { verifyVercelGatewayKey } = await import("@/lib/ai/vercel-gateway")
                await verifyVercelGatewayKey(signal)
                emit("success", "Chave aceita pelo Vercel AI Gateway")
            }
            const models = await listAiModels(providerId, { fresh: true, signal })
            if (models.length === 0) return warnResult(`${name} respondeu, mas sem modelos disponíveis`)
            emit("success", `${models.length} modelo(s) disponíveis`)
            const keysWarning = await checkEachKey(providerId, emit, signal)
            if (keysWarning) return warnResult(keysWarning)
            return `${name} respondendo (${models.length} modelos)`
        } catch (error) {
            fail(error instanceof AiProviderError ? error.message : `Falha ao consultar o ${name}`)
        }
    }
}

/** "Inteligência artificial": os usos ligados precisam estar disponíveis. */
const testAiHub: IntegrationTester = async ({ emit }) => {
    const problems: string[] = []
    let enabled = 0
    for (const feature of AI_FEATURE_IDS) {
        const dto = await getAiFeature(feature)
        if (!dto.settings.enabled) {
            emit("info", `${AI_FEATURE_LABELS[feature]}: desligado`)
            continue
        }
        enabled += 1
        if (dto.availability.available) emit("success", `${AI_FEATURE_LABELS[feature]}: disponível`)
        else {
            emit("error", `${AI_FEATURE_LABELS[feature]}: ${dto.availability.reason}`)
            problems.push(`${AI_FEATURE_LABELS[feature]}: ${dto.availability.reason}`)
        }
    }
    if (problems.length) fail(problems.join(" · "))
    if (enabled === 0) return warnResult("Nenhum uso de IA ligado")
    return "Usos de IA disponíveis"
}

export const AI_TESTERS = {
    ai: testAiHub,
    ai_gemini: providerTester("gemini"),
    ai_openai: providerTester("openai"),
    ai_anthropic: providerTester("anthropic"),
    ai_opencode_go: providerTester("opencode-go"),
    ai_deepseek: providerTester("deepseek"),
    ai_command_code: providerTester("command-code"),
    ai_vercel_gateway: providerTester("vercel-gateway"),
    ai_jev: providerTester("jev"),
} satisfies Record<string, IntegrationTester>
