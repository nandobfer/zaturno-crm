/**
 * Regra do reset do atendimento por número de WhatsApp (ZC-42). Módulo PURO, usado pela leitura das opções e
 * pelo reset, para que as opções oferecidas sejam exatamente as que o servidor aceita.
 *
 * - `numero` informado (fora `todos`) que não é de nenhuma conversa do contato: não encontrado, sempre.
 * - Empresa com um número cadastrado (ou nenhum), ou contato com conversa em no máximo um número: reset total
 *   (um `numero` do contato não restringe nada) e as memórias do contato saem.
 * - `numero: "todos"`: reset total.
 * - Contato em dois ou mais números e sem `numero`: é preciso escolher (opções = números com conversa + todos).
 * - Número escolhido: se outra conversa do contato continua com histórico (≥ 1 mensagem), apagar as memórias
 *   é escolha explícita (`apagarMemorias`); se não, é o último e as memórias saem.
 */

/** `"sem"` = conversas antigas sem número (o mesmo valor do filtro de números do Atendimento). */
export const RESET_NO_NUMBER = "sem"
export const RESET_ALL_NUMBERS = "todos"

export interface ResetScopeConversation {
    id: string
    /** Id do número da conversa; `null` = conversa antiga sem número. */
    numero: string | null
    mensagens: number
}

export interface ResetScopeInput {
    numerosDaEmpresa: number
    conversas: ResetScopeConversation[]
    numero?: string
    apagarMemorias?: boolean
}

export interface ResetNumberGroup {
    /** Id do número ou `"sem"`. */
    numero: string
    conversationIds: string[]
    mensagens: number
}

export type ResetScope =
    | { kind: "ok"; conversationIds: string[]; total: boolean; purgeMemories: boolean; numero: string }
    | { kind: "number_required"; opcoes: ResetNumberGroup[] }
    | { kind: "memory_choice_required" }
    | { kind: "number_not_found" }

const keyOf = (conversation: ResetScopeConversation) => conversation.numero ?? RESET_NO_NUMBER

/** Números distintos das conversas do contato, na ordem em que aparecem. */
export function groupByNumber(conversas: ResetScopeConversation[]): ResetNumberGroup[] {
    const groups = new Map<string, ResetNumberGroup>()
    for (const conversation of conversas) {
        const key = keyOf(conversation)
        const group = groups.get(key) ?? { numero: key, conversationIds: [], mensagens: 0 }
        group.conversationIds.push(conversation.id)
        group.mensagens += conversation.mensagens
        groups.set(key, group)
    }
    return [...groups.values()]
}

/** O reset por número só existe com mais de um número na empresa e o contato em mais de um deles. */
export function needsNumberChoice(numerosDaEmpresa: number, conversas: ResetScopeConversation[]): boolean {
    return numerosDaEmpresa > 1 && groupByNumber(conversas).length > 1
}

/** Resetar só este número deixa o contato sem histórico nos outros? (Então as memórias saem sozinhas.) */
export function isLastWithHistory(conversas: ResetScopeConversation[], numero: string): boolean {
    return numero === RESET_ALL_NUMBERS || !conversas.some((conversation) => keyOf(conversation) !== numero && conversation.mensagens > 0)
}

export function resolveResetScope(input: ResetScopeInput): ResetScope {
    const all = input.conversas.map((conversation) => conversation.id)
    const total: ResetScope = { kind: "ok", conversationIds: all, total: true, purgeMemories: true, numero: RESET_ALL_NUMBERS }
    const groups = groupByNumber(input.conversas)
    // Número informado que não é de nenhuma conversa do contato nunca vira reset total (nem com um número só).
    if (input.numero && input.numero !== RESET_ALL_NUMBERS && !groups.some((group) => group.numero === input.numero)) return { kind: "number_not_found" }
    if (!needsNumberChoice(input.numerosDaEmpresa, input.conversas)) return total
    if (input.numero === RESET_ALL_NUMBERS) return total
    if (!input.numero) return { kind: "number_required", opcoes: groups }
    const chosen = groups.find((group) => group.numero === input.numero)
    if (!chosen) return { kind: "number_not_found" }
    const othersWithHistory = !isLastWithHistory(input.conversas, chosen.numero)
    if (!othersWithHistory) return { kind: "ok", conversationIds: chosen.conversationIds, total: false, purgeMemories: true, numero: chosen.numero }
    if (input.apagarMemorias === undefined) return { kind: "memory_choice_required" }
    return { kind: "ok", conversationIds: chosen.conversationIds, total: false, purgeMemories: input.apagarMemorias, numero: chosen.numero }
}
