/**
 * Foco visível só pelo teclado (padrão do DS Zaturno), em anel interno para não ser cortado pela
 * rolagem do menu. A cor acompanha o fundo do menu (`--crm-side-focus`, crm.css).
 */
export const SIDEBAR_FOCUS_RING = "outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--crm-side-focus)]"

/** Variantes de entrada dos itens — copiadas do `DashboardSidebar` do Smart Desk. */
export const sidebarItemVariants = {
    hidden: { opacity: 0, x: -8 },
    show: { opacity: 1, x: 0 },
}
