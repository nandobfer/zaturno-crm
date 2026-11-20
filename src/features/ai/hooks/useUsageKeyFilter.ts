"use client"

import { useMemo } from "react"
import { urlFilterCodecs, useUrlFilters } from "@/features/cadastros/hooks/useUrlFilters"
import { isAiApiKeyProviderId } from "../api-keys"
import type { AiProviderId } from "@/lib/ai/providers"
import { resolveUsageKey, usageKeyOptions, USAGE_KEY_ALL } from "../usage-key-filter"
import { useAiApiKeys } from "./useAiApiKeys"

const DEFAULTS = { usageKey: USAGE_KEY_ALL }
const SCHEMA = { usageKey: urlFilterCodecs.string() }

/**
 * Chave de API da aba Consumo na URL (`usageKey`, padrão "Todas" omitido). Id que não é do chaveiro
 * do provedor volta para "Todas" (depois que o chaveiro carregou).
 */
export function useUsageKeyFilter(provider: AiProviderId) {
    const keyRing = isAiApiKeyProviderId(provider) ? provider : null
    const keys = useAiApiKeys(keyRing)
    const [values, setValues] = useUrlFilters(DEFAULTS, SCHEMA)
    const list = useMemo(() => keys.data?.keys ?? [], [keys.data])
    const value = keys.data ? resolveUsageKey(values.usageKey, list) : USAGE_KEY_ALL
    const options = useMemo(() => usageKeyOptions(list), [list])
    return {
        value,
        options,
        loading: keys.isLoading,
        setValue: (next: string) => setValues({ usageKey: next }),
        /** Valor enviado à API (omitido em "Todas"). */
        queryKey: value === USAGE_KEY_ALL ? undefined : value,
    }
}
