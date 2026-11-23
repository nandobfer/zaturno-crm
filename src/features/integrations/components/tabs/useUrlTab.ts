"use client"

import { useGuardedTab, useTabRoute } from "@/features/layout/tabs/useTabRoute"

/** Parâmetro antigo da aba (`?aba=`): hoje só redireciona para o caminho da aba (ZC-27). */
export const TAB_PARAM = "aba"

/** Caminho da integração, onde ficam as abas dela: `/administracao/integracoes/<id>`. */
export const integrationTabBase = (id: string) => `/administracao/integracoes/${id}`

/**
 * Aba ativa no caminho (`<basePath>/<aba>`, ZC-27): a base, a aba desconhecida e o endereço antigo `?aba=` redirecionam
 * para a aba visível pedida ou para `fallback`. Trocar de aba muda o caminho e o histórico do navegador, sem remontar a
 * tela; com alterações não salvas pede "Descartar alterações?": `pendingTab` fica preenchido até confirmar
 * (`confirmDiscard`) ou cancelar (`cancelDiscard`).
 */
export function useUrlTab<T extends string>(basePath: string, visible: readonly T[], fallback: T, hasChanges: boolean, discard: () => void) {
    const ordered = visible.includes(fallback) ? [fallback, ...visible.filter((tab) => tab !== fallback)] : visible
    const route = useTabRoute<T>(basePath, ordered, { legacyParam: TAB_PARAM })
    const tab = route.active ?? fallback
    const { select, pendingTab, confirmDiscard, cancelDiscard } = useGuardedTab({ active: tab, go: route.go }, hasChanges, discard)
    return { tab, requestTab: select, pendingTab, confirmDiscard, cancelDiscard }
}
