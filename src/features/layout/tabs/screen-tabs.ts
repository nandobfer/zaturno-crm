import type { PermissionKey } from "@/lib/permissions/catalog"

/**
 * Aba de tela com endereço próprio (ZC-27): cada aba é um segmento do caminho
 * (`/{empresa}/configuracoes/whatsapp`), para recarregar, compartilhar e ter guia por aba. O caminho-base da tela
 * sempre redireciona para a primeira aba visível. Módulo PURO: lido pelo catálogo de guias no servidor e pelas telas.
 */
export interface ScreenTab<T extends string = string> {
    id: T
    label: string
    /** Basta uma (OR). Sem permissões, a aba é de quem vê a tela. */
    permissoes?: readonly PermissionKey[]
}

/** Abas que a pessoa pode ver, na ordem da tela. */
export function visibleScreenTabs<T extends string>(tabs: readonly ScreenTab<T>[], canAny: (keys: readonly PermissionKey[]) => boolean): T[] {
    return tabs.filter((tab) => !tab.permissoes?.length || canAny(tab.permissoes)).map((tab) => tab.id)
}

/** Caminho da aba: `/acme/configuracoes` + `fontes` → `/acme/configuracoes/fontes`. */
export function screenTabPath(basePath: string, tab: string): string {
    return `${basePath.replace(/\/+$/, "")}/${tab}`
}

export function isScreenTab<T extends string>(tabs: readonly ScreenTab<T>[] | readonly T[], value: string | null | undefined): value is T {
    if (!value) return false
    return tabs.some((tab) => (typeof tab === "string" ? tab : tab.id) === value)
}
