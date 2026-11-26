import { API_KEY_ID_PATTERN, type AiApiKeyDto } from "./api-keys"

/**
 * Filtro por chave de API da aba Consumo de um provedor (módulo PURO: tela, rota e agregação).
 * Valores: `all` (todas, padrão omitido da URL), o id de uma chave do chaveiro, `none` (sem chave
 * identificada: histórico anterior ao chaveiro e chamadas com a chave do `.env`) e `removed` (chaves
 * que já saíram do chaveiro).
 */

export const USAGE_KEY_ALL = "all"
export const USAGE_KEY_NONE = "none"
export const USAGE_KEY_REMOVED = "removed"

/** Valores aceitos pela rota (fora disso: 422, sem modo permissivo). */
export const USAGE_KEY_PATTERN = new RegExp(`^(${USAGE_KEY_ALL}|${USAGE_KEY_NONE}|${USAGE_KEY_REMOVED}|${API_KEY_ID_PATTERN.source.slice(1, -1)})$`)

export function isUsageKeyValue(value: string): boolean {
    return USAGE_KEY_PATTERN.test(value)
}

/** `$match` do filtro: `apiKeyId: null` também casa com o campo ausente (registros antigos). */
export function usageKeyMatch(value: string | undefined, currentKeyIds: readonly string[]): Record<string, unknown> {
    if (!value || value === USAGE_KEY_ALL) return {}
    if (value === USAGE_KEY_NONE) return { apiKeyId: null }
    if (value === USAGE_KEY_REMOVED) return { apiKeyId: { $nin: [null, ...currentKeyIds] } }
    return { apiKeyId: value }
}

export interface UsageKeyOption {
    value: string
    label: string
}

/** Opções na ordem: Todas → chaves do chaveiro (as em uso marcadas; várias podem estar em uso) → sem chave identificada → removidas. */
export function usageKeyOptions(keys: readonly AiApiKeyDto[]): UsageKeyOption[] {
    return [
        { value: USAGE_KEY_ALL, label: "Todas as chaves" },
        ...keys.map((key) => ({ value: key.id, label: key.active ? `${key.name} (em uso)` : key.name })),
        { value: USAGE_KEY_NONE, label: "Sem chave identificada (histórico)" },
        { value: USAGE_KEY_REMOVED, label: "Chaves removidas" },
    ]
}

/** Valor da URL que a tela usa: id inexistente (ou lixo) volta para "Todas". */
export function resolveUsageKey(value: string | null | undefined, keys: readonly AiApiKeyDto[]): string {
    if (!value || !isUsageKeyValue(value)) return USAGE_KEY_ALL
    if (value === USAGE_KEY_ALL || value === USAGE_KEY_NONE || value === USAGE_KEY_REMOVED) return value
    return keys.some((key) => key.id === value) ? value : USAGE_KEY_ALL
}
