import type { AiModelDto } from "./providers"

/**
 * Catálogo do OpenCode Go (módulo PURO, adaptado do My Tasks): converte a lista `GET /openai/v1/models`
 * do gateway em modelos do CRM e decide por qual API (e SDK) cada modelo é chamado.
 */

/** Gateway do OpenCode Go (plano Go): cada família de API tem a sua base abaixo desta raiz. */
export const OPENCODE_GO_BASE_URL = "https://opencode.ai/inference/go"
export const OPENCODE_GO_API_URL = `${OPENCODE_GO_BASE_URL}/openai/v1`
/** `User-Agent` próprio exigido pelo Go para clientes de terceiros (não o nome genérico da SDK). */
export const OPENCODE_GO_USER_AGENT = "CRM Marketing Zaturno (opencode-go)"

/** APIs do gateway, na ordem de preferência quando um modelo oferece mais de uma. */
export const OPENCODE_GO_APIS = ["chat-completions", "responses", "messages", "generate-content"] as const
export type OpencodeGoApi = (typeof OPENCODE_GO_APIS)[number]

/** Base padrão de cada API (usada quando o catálogo não informa ou informa fora do gateway). */
export const OPENCODE_GO_API_BASES: Record<OpencodeGoApi, string> = {
    "chat-completions": `${OPENCODE_GO_BASE_URL}/openai/v1`,
    responses: `${OPENCODE_GO_BASE_URL}/openai/v1`,
    messages: `${OPENCODE_GO_BASE_URL}/anthropic/v1`,
    "generate-content": `${OPENCODE_GO_BASE_URL}/google/v1beta`,
}

/** Esforços de raciocínio que a AI SDK aceita (opção `reasoning`); o Go informa quais cada modelo usa. */
export const OPENCODE_GO_REASONING_LEVELS = ["none", "minimal", "low", "medium", "high", "xhigh"] as const
export type OpencodeGoReasoningLevel = (typeof OPENCODE_GO_REASONING_LEVELS)[number]

export function isOpencodeGoReasoningLevel(value: string): value is OpencodeGoReasoningLevel {
    return (OPENCODE_GO_REASONING_LEVELS as readonly string[]).includes(value)
}

/** Modelo como o gateway devolve (só os campos usados). */
export interface OpencodeGoRawModel {
    id: string
    name?: string
    type?: string
    canonical_id?: string
    modalities?: { input?: string[] }
    capabilities?: { reasoning?: { supported?: boolean; effort?: string[] } }
    limit?: { context?: number }
    api?: Partial<Record<string, { base_url?: string }>>
}

export interface OpencodeGoRoute {
    api: OpencodeGoApi
    baseURL: string
}

/** API e base de um modelo. Base fora do gateway do Go é ignorada: a chave nunca vai para outro host. */
export function opencodeGoRoute(raw: OpencodeGoRawModel | undefined): OpencodeGoRoute {
    const api = OPENCODE_GO_APIS.find((candidate) => raw?.api?.[candidate]) ?? "chat-completions"
    const declared = raw?.api?.[api]?.base_url?.replace(/\/+$/, "")
    const baseURL = declared && declared.startsWith(`${OPENCODE_GO_BASE_URL}/`) ? declared : OPENCODE_GO_API_BASES[api]
    return { api, baseURL }
}

/** Modelo utilizável pelo CRM: de texto e numa das APIs suportadas. */
export function isUsableOpencodeGoModel(raw: OpencodeGoRawModel): boolean {
    if (raw.type && raw.type !== "chat") return false
    if (!raw.api) return true
    return OPENCODE_GO_APIS.some((api) => raw.api?.[api])
}

export function toOpencodeGoModel(raw: OpencodeGoRawModel): AiModelDto {
    const efforts = raw.capabilities?.reasoning?.supported === false ? [] : (raw.capabilities?.reasoning?.effort ?? []).filter(isOpencodeGoReasoningLevel)
    const group = raw.canonical_id?.includes("/") ? raw.canonical_id.split("/")[0]! : null
    return {
        id: raw.id,
        name: raw.name || raw.id,
        variants: [...new Set(efforts)],
        group,
        contextWindow: typeof raw.limit?.context === "number" ? raw.limit.context : null,
    }
}

export function toOpencodeGoModels(list: readonly OpencodeGoRawModel[]): AiModelDto[] {
    return list.filter((raw) => typeof raw?.id === "string" && isUsableOpencodeGoModel(raw)).map(toOpencodeGoModel).sort((a, b) => a.id.localeCompare(b.id))
}

/** Modelo gratuito do Go (`*-free`): o Go pode bloqueá-lo fora do OpenCode. */
function isFreeModelId(modelId: string | null | undefined): boolean {
    return typeof modelId === "string" && /-free$/i.test(modelId.trim())
}

/** Mensagens acionáveis (pt-BR, sem a chave) para os status HTTP do gateway do OpenCode Go. */
export function opencodeGoStatusMessage(status: number, modelId?: string | null): string | null {
    if (status === 401) return "O OpenCode Go recusou a chave (HTTP 401): confira a chave oc_sk_… em Integrações › Inteligência artificial › OpenCode Go"
    if (status === 403 && isFreeModelId(modelId)) return `O OpenCode Go recusou o modelo gratuito ${modelId!.trim()} (HTTP 403): escolha um modelo pago do plano Go`
    if (status === 403) return "O OpenCode Go negou acesso ao modelo (HTTP 403): confira o plano da assinatura e a região em Settings › Privacy do OpenCode"
    if (status === 429) return "Limite do plano OpenCode Go atingido (HTTP 429): aguarde a janela do plano ou habilite o Extra Usage no OpenCode"
    return null
}
