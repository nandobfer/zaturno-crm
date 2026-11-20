import { Building2, Car, Factory, ShoppingCart, Sprout, Store, Tractor, Truck, Warehouse, Wheat, type LucideIcon } from "lucide-react"

/**
 * Identidade do CRM além da cor e do logo (#189): ícone, descrição, fundo do menu e capa do cartão do hub.
 * Módulo puro (cliente e servidor). Ícones só do registro aprovado do Design System.
 */

export const COMPANY_ICONS = {
    predio: { label: "Prédio", icon: Building2 },
    loja: { label: "Loja", icon: Store },
    carro: { label: "Carro", icon: Car },
    caminhao: { label: "Caminhão", icon: Truck },
    trator: { label: "Trator", icon: Tractor },
    broto: { label: "Broto", icon: Sprout },
    trigo: { label: "Trigo", icon: Wheat },
    armazem: { label: "Armazém", icon: Warehouse },
    fabrica: { label: "Fábrica", icon: Factory },
    carrinho: { label: "Carrinho de compras", icon: ShoppingCart },
} as const satisfies Record<string, { label: string; icon: LucideIcon }>

export type CompanyIcon = keyof typeof COMPANY_ICONS
export const COMPANY_ICON_IDS = Object.keys(COMPANY_ICONS) as [CompanyIcon, ...CompanyIcon[]]
export const DEFAULT_COMPANY_ICON: CompanyIcon = "predio"

/** Ícone do CRM; valor desconhecido (cadastro antigo) vira o prédio. */
export function companyIcon(id: string | null | undefined): LucideIcon {
    return COMPANY_ICONS[(id ?? "") as CompanyIcon]?.icon ?? Building2
}

/** Fundo do menu lateral para quem usa o tema Padrão. */
export const COMPANY_MENUS = ["marca", "escuro", "claro"] as const
export type CompanyMenu = (typeof COMPANY_MENUS)[number]
export const COMPANY_MENU_LABELS: Record<CompanyMenu, string> = { marca: "Marca", escuro: "Escuro", claro: "Claro" }

export const COMPANY_DESCRIPTION_MAX = 80

/** Capa do cartão do hub: JPG, PNG ou WebP até 2 MB, mínimo 1200 × 400 px, proporção 3:1. */
export const COVER_MAX_BYTES = 2 * 1024 * 1024
export const COVER_TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" }
export const COVER_MIN_WIDTH = 1200
export const COVER_MIN_HEIGHT = 400
export const COVER_RATIO = 3
export const COVER_TYPE_MESSAGE = "Envie uma imagem JPG, PNG ou WebP de até 2 MB"
export const COVER_SIZE_MESSAGE = "A capa precisa ter pelo menos 1200 × 400 px"

/** Imagem fora de 3:1 (2% de folga) pede o ajuste de enquadramento antes de salvar. */
export function coverNeedsFraming(width: number, height: number): boolean {
    return Math.abs(width / height - COVER_RATIO) > COVER_RATIO * 0.02
}

/** Evento de tempo real: cor, logo, nome, descrição, ícone, capa ou fundo do menu mudaram (payload: `companyId`). */
export const COMPANY_IDENTITY_UPDATED_EVENT = "company-identity-updated"
