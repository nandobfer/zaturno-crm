import { aiAgentsTester, type AiAgentCheck } from "@nandobfer/integracoes/ia/agents/server"
import { AI_FEATURE_IDS, AI_FEATURE_LABELS } from "../constants"
import { getAiFeature } from "./settings"

/**
 * Teste da página "Agentes" (ZC-75, `aiAgentsTester` da biblioteca): a disponibilidade de cada configuração de IA do
 * Zaturno. Verde com todas as ligadas disponíveis, amarelo com parte (ou nenhuma ligada) e erro com nenhuma disponível.
 */
export async function zaturnoAgentChecks(): Promise<AiAgentCheck[]> {
    return Promise.all(
        AI_FEATURE_IDS.map(async (feature) => {
            const dto = await getAiFeature(feature)
            return { label: AI_FEATURE_LABELS[feature], enabled: dto.settings.enabled, availability: dto.availability }
        }),
    )
}

export const testAgentsHub = aiAgentsTester(zaturnoAgentChecks)
