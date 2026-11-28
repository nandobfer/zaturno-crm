/**
 * Rede de memórias do app (aba "Memórias" da integração Engramind, ZC-71) — módulo PURO: tela e servidor.
 * Lista de permissão do proxy só leitura (no padrão do `proxy-policy.ts` do dndicas): só estas operações do modo app
 * passam; criar, editar, mover, arquivar ou excluir memória, categorias, agentes, tokens, assinaturas, canais e
 * webhook recebem 403 `ENGRAMIND_READ_ONLY` sem chamar o Engramind. Operação nova só passa quando entra aqui.
 */

/** Proxy da rede do app (rota própria da integração Engramind na central). */
export const APP_UNIVERSE_PROXY_PATH = "/api/integrations/engramind/universo"
/** Rótulos legíveis dos canais da rede do app. */
export const APP_UNIVERSE_LABELS_PATH = "/integrations/engramind/universo-rotulos"

export const APP_UNIVERSE_READ_OPERATIONS = [
    "whoami",
    "get_consumer_settings",
    "list_categories",
    "list_agents",
    "get_agent",
    "list_subscriptions",
    "list_channels",
    "get_channel",
    "channel_stats",
    "list_memories",
    "get_memory",
    "memory_history",
    "search_memories",
    "get_hints",
    "get_app",
] as const

export function appUniverseAccessOf(operation: string | null): "view" | "blocked" {
    return operation && (APP_UNIVERSE_READ_OPERATIONS as readonly string[]).includes(operation) ? "view" : "blocked"
}

export const MEMORIES_READ_ONLY_MESSAGE = "A aba Memórias é só para leitura: as memórias são editadas nas telas de cada agente."
export const MEMORIES_FORBIDDEN_MESSAGE = "Ver a rede de memórias exige visualizar a integração de Inteligência artificial e acesso a todas as empresas."

/** Caminho da aba e do canal dentro da integração (`/administracao/integracoes/engramind/memorias/canais/<slug>`). */
export const MEMORIES_TAB_PATH = "/administracao/integracoes/engramind/memorias"
export const memoriesChannelHref = (slug: string) => `${MEMORIES_TAB_PATH}/canais/${encodeURIComponent(slug)}`
