import type { LucideIcon } from "lucide-react"
import type { PermissionKey } from "@/lib/permissions/catalog"

export type NavBadgeKey = "unread" | "leads" | "alerts"

/**
 * Recurso que a EMPRESA precisa usar para o item aparecer (além da permissão). `stock` = fonte de estoque escolhida;
 * `visits` = Visitas ligado (Configurações › Carteira, issue #51).
 */
export type NavFeatureKey = "stock" | "visits"
export type NavFeatures = Partial<Record<NavFeatureKey, boolean>>

/** Item de navegação como é DECLARADO (antes do filtro de permissão). */
export interface NavItemDef {
    label: string
    /** Título exibido no cabeçalho da página. */
    title: string
    /** Caminho relativo: na área da empresa é prefixado por `/{slug}`. */
    href: string
    icon: LucideIcon
    /** Chaves que liberam o item (semântica OR). Ausente = sempre visível. */
    requires?: readonly PermissionKey[]
    /** Só aparece quando a empresa usa o recurso (`withFeatures`). */
    feature?: NavFeatureKey
    badge?: NavBadgeKey
    /**
     * Item de empresa (seção Empresas do menu global, ZC-22): no lugar de `icon`, o logo da empresa ou, sem logo, o
     * ícone do cadastro. `icon` continua como reserva.
     */
    company?: NavCompanyGlyph
}

export interface NavCompanyGlyph {
    logoUrl: string | null
    icone?: string
}

/**
 * Seção do menu (padrão SideNavigation do DS Zaturno): título em caixa-alta, até 7 itens, recolhível.
 * Sem `label`, os itens ficam soltos no topo (sem título nem recolhimento).
 */
export interface NavSectionDef {
    /** Identificador estável (chave da preferência aberta/fechada salva no navegador). */
    id: string
    label?: string
    /** Área do menu (`NavAreaDef.id`) a que a seção pertence. Ausente = menu sem áreas. */
    area?: string
    items: readonly NavItemDef[]
}

/** Área do menu (seletor no topo do menu lateral, #188): ao escolher, o menu mostra só as seções dela. */
export interface NavAreaDef {
    id: string
    label: string
    icon: LucideIcon
}

export type NavBadges = Partial<Record<NavBadgeKey, number>>
