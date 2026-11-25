import type { AiModelDto } from "./providers"

/**
 * Catálogo do Command Code (módulo PURO): converte a lista `GET /provider/v1/models` da Provider API em
 * modelos do CRM e decide por qual API (e SDK) cada modelo é chamado.
 */

/** Provider API do Command Code: as três APIs (Chat Completions, Responses e Messages) ficam abaixo desta base. */
export const COMMAND_CODE_BASE_URL = "https://api.commandcode.ai/provider/v1"

/** Rotas da Provider API, na ordem de preferência quando um modelo atende mais de uma. */
export const COMMAND_CODE_ENDPOINTS = ["/chat/completions", "/responses", "/messages"] as const
export type CommandCodeEndpoint = (typeof COMMAND_CODE_ENDPOINTS)[number]

/** Esforços de raciocínio oferecidos (opção `reasoning` da AI SDK) nos modelos que os aceitam. */
export const COMMAND_CODE_REASONING_LEVELS = ["low", "medium", "high"] as const
export type CommandCodeReasoningLevel = (typeof COMMAND_CODE_REASONING_LEVELS)[number]

export function isCommandCodeReasoningLevel(value: string): value is CommandCodeReasoningLevel {
    return (COMMAND_CODE_REASONING_LEVELS as readonly string[]).includes(value)
}

/** Modelo como a Provider API devolve (só os campos usados). */
export interface CommandCodeRawModel {
    id: string
    name?: string
    context_length?: number
    supported_endpoints?: string[]
}

function isEndpoint(value: string): value is CommandCodeEndpoint {
    return (COMMAND_CODE_ENDPOINTS as readonly string[]).includes(value)
}

/** Rota de um modelo pela ordem de preferência; sem catálogo ou sem rota conhecida, Chat Completions. */
export function commandCodeRoute(raw: CommandCodeRawModel | undefined): CommandCodeEndpoint {
    const declared = raw?.supported_endpoints ?? []
    return COMMAND_CODE_ENDPOINTS.find((endpoint) => declared.includes(endpoint)) ?? "/chat/completions"
}

/** Modelo utilizável pelo CRM: atendido por alguma das APIs suportadas. */
export function isUsableCommandCodeModel(raw: CommandCodeRawModel): boolean {
    return (raw.supported_endpoints ?? []).some(isEndpoint)
}

const isClaude = (raw: CommandCodeRawModel) => commandCodeRoute(raw) === "/messages"
/** Mesma regra dos modelos de raciocínio do provedor OpenAI do CRM. */
const isOpenAiReasoning = (id: string) => /^(o\d|gpt-[5-9])/i.test(id)

/**
 * O catálogo não informa raciocínio: as variantes só aparecem nos modelos que comprovadamente aceitam
 * (Claude pela Messages e os modelos de raciocínio da OpenAI); os demais ficam sem variante.
 */
export function commandCodeVariants(raw: CommandCodeRawModel): string[] {
    return isClaude(raw) || isOpenAiReasoning(raw.id) ? [...COMMAND_CODE_REASONING_LEVELS] : []
}

function commandCodeGroup(id: string): string | null {
    if (id.includes("/")) return id.split("/")[0]!
    if (/^claude-/i.test(id)) return "anthropic"
    if (/^gpt-/i.test(id)) return "openai"
    return null
}

export function toCommandCodeModel(raw: CommandCodeRawModel): AiModelDto {
    return {
        id: raw.id,
        name: raw.name || raw.id,
        variants: commandCodeVariants(raw),
        group: commandCodeGroup(raw.id),
        contextWindow: typeof raw.context_length === "number" ? raw.context_length : null,
    }
}

export function toCommandCodeModels(list: readonly CommandCodeRawModel[]): AiModelDto[] {
    return list.filter((raw) => typeof raw?.id === "string" && isUsableCommandCodeModel(raw)).map(toCommandCodeModel).sort((a, b) => a.id.localeCompare(b.id))
}

/** Mensagens acionáveis (pt-BR, sem a chave) para os status HTTP da Provider API; `code` vem do envelope de erro. */
export function commandCodeStatusMessage(status: number, code?: string | null): string | null {
    if (status === 401) return "O Command Code recusou a chave (HTTP 401): confira a chave em Integrações › Inteligência artificial › Command Code"
    if (status === 403 && code === "upgrade_required") return "O plano Go do Command Code não dá acesso à API (HTTP 403): use GOAT, Pro, Max, Team ou Provider"
    if (status === 403 && code === "model_region_unavailable") return "O modelo não é atendido na sua região (HTTP 403)"
    if (status === 403) return "O Command Code negou acesso ao modelo (HTTP 403)"
    if (status === 429) return "Limite de requisições do Command Code atingido (HTTP 429): aguarde e tente novamente"
    return null
}
