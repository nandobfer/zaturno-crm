import { clearAiCatalogCache, listAiModels } from "@/lib/ai/catalog"
import { AiProviderError } from "@/lib/ai/errors"
import { AI_PROVIDERS, type AiProviderId } from "@/lib/ai/providers"
import { fail, warnResult, type IntegrationTester } from "@/features/integrations/testers/types"
import { AI_FEATURE_IDS, AI_FEATURE_LABELS } from "../constants"
import { getAiFeature } from "./settings"

/** Teste de um provedor: lista os modelos com a credencial salva. */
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
