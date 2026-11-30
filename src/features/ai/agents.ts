import { createAiAgentRegistry, defineAiAgent } from "@nandobfer/integracoes/ia/agents"
import { SALES_AGENT_NAME } from "@/features/sales-agent/constants"
import { AI_FEATURE_LABELS, AI_TAB_LABELS } from "./constants"
import { AI_USAGE_EXTRA_LABELS } from "./usage"

/**
 * Agentes do Zaturno que usam IA (ZC-75), declarados no core de agentes da biblioteca (`/ia/agents`) — módulo PURO.
 * Cada agente é uma aba da página "Agentes" (o id é o da aba, o mesmo de antes) e lista as configurações salvas em
 * `ai_feature_settings` (`settingsKeys`, as chaves de sempre). Provedores, chaves, consumo e geração são da
 * biblioteca; o prompt, as ferramentas e a tela de cada agente são do Zaturno.
 */
export const ZATURNO_AI_AGENTS = createAiAgentRegistry([
    defineAiAgent({
        id: "agente-vendedor",
        label: SALES_AGENT_NAME,
        role: "Atende os clientes pelo WhatsApp: qualifica, busca produtos, cota e passa a conversa ao vendedor",
        settingsKeys: ["sales-agent"],
        // O JEV entra como decisão auxiliar (sub-configuração `jev`), não como provedor principal.
        requirements: { needsTools: true },
    }),
    defineAiAgent({
        id: "agente-classificador",
        label: AI_FEATURE_LABELS.classificador,
        role: "Classifica a base de clientes, explica a classe e sugere pesos, cortes e produtos afins",
        settingsKeys: ["classificador", "classificador-explanation", "classificador-weights", "classificador-affinities"],
        // A sugestão de produtos afins aceita o JEV como provedor.
        requirements: { allowJev: true },
    }),
    defineAiAgent({
        id: "agente-garimpeiro",
        label: AI_FEATURE_LABELS.garimpeiro,
        role: "Prospecta empresas na web e entrega leads qualificados ao funil",
        settingsKeys: ["garimpeiro"],
        requirements: { needsTools: true },
    }),
    defineAiAgent({
        id: "assistente",
        label: AI_FEATURE_LABELS.assistant,
        role: "Conversa com quem usa o CRM e executa as ferramentas do Zaturno, com confirmação nas destrutivas",
        settingsKeys: ["assistant"],
        requirements: { needsTools: true },
    }),
    defineAiAgent({ id: "resumo", label: AI_FEATURE_LABELS.summary, role: "Resume a conversa em uma linha na passagem ao vendedor", settingsKeys: ["summary"] }),
    defineAiAgent({ id: "transcricao", label: AI_FEATURE_LABELS.transcription, role: "Transcreve os áudios recebidos no Atendimento", settingsKeys: ["transcription"] }),
    defineAiAgent({
        id: "leitura-documentos",
        label: AI_FEATURE_LABELS["knowledge-reading"],
        role: "Lê os documentos da base de conhecimento do Agente Atendente e sugere os cartões",
        settingsKeys: ["knowledge-reading"],
    }),
])

/** Rótulo de cada origem de consumo (`feature` gravado no consumo → coluna "Recurso" da aba Consumo da biblioteca). */
export const AI_CONSUMPTION_ORIGIN_LABELS: Record<string, string> = { ...AI_FEATURE_LABELS, ...AI_USAGE_EXTRA_LABELS }

/** Link da aba do agente dono de uma configuração salva (`ai_feature_settings.feature`). */
export function agentTabHref(feature: string, basePath: string): string | null {
    const agent = ZATURNO_AI_AGENTS.bySettingsKey(feature)
    return agent ? `${basePath}/${agent.id}` : null
}

/** Rótulo da aba de um agente (o mesmo do menu da página "Agentes"). */
export const agentTabLabel = (id: string): string => (AI_TAB_LABELS as Record<string, string>)[id] ?? id
