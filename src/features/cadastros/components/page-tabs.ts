/**
 * Abas de página (Configurações, Minha carteira, integrações): mesmo desenho das abas de Fretes do
 * Smart Desk, com a cor primária da empresa. A lista é o `PageTabList` (`components/ui/page-tab-list`),
 * que rola na horizontal quando as abas não cabem.
 */
export const PAGE_TAB_CLASS_NAME = [
    "inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-lg px-4 py-1.5",
    "text-sm font-medium text-muted-foreground transition-all",
    "hover:bg-background/60 hover:text-foreground",
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
    "aria-selected:bg-primary aria-selected:text-primary-foreground aria-selected:shadow-sm",
    "aria-selected:hover:bg-primary aria-selected:hover:text-primary-foreground",
].join(" ")
