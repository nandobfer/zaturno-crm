import type { ScreenTab } from "@/features/layout/tabs/screen-tabs"
import { PAGE_TITLES } from "@/features/layout/page-titles"
import { SETTINGS_SUB_TABS, SETTINGS_TABS } from "@/features/settings/tabs"
import type { GuideRouteDef } from "./routes"

/**
 * Abas com caminho próprio no catálogo dos guias (ZC-27). A página da aba é um segmento dinâmico (`[aba]`, `[secao]`)
 * e cada grupo a expande nas abas reais, para haver um guia por aba: `/{empresa}/configuracoes/{aba}` →
 * `/{empresa}/configuracoes/whatsapp`, `/{empresa}/configuracoes/fontes`… Na aba sem guia próprio vale o guia da
 * `reserva` (a tela), e os elementos destacáveis da tela valem em todas as abas dela.
 *
 * O teste do catálogo confere que toda página `[aba]`/`[secao]` tem grupo e que todo grupo aponta para uma página real.
 */
export interface TabRouteGroup {
    /** Padrão do arquivo da página: `[aba]` vira `{aba}` e `[secao]` vira `{secao}`. */
    pagina: string
    /** Caminho da tela sem a aba (padrão do catálogo, com `{empresa}`/`{id}` quando houver). */
    base: string
    /** Padrão cujo guia vale quando a aba não tem guia próprio (a tela). */
    reserva: string
    /** Título da tela; o da aba é `<titulo> › <aba>`. */
    titulo: string
    escopo: GuideRouteDef["escopo"]
    abas: readonly ScreenTab[]
}

const SETTINGS = "/{empresa}/configuracoes"

const SETTINGS_SUB_LABEL = (id: string) => SETTINGS_TABS.find((tab) => tab.id === id)?.label ?? id

export const TAB_ROUTE_GROUPS: readonly TabRouteGroup[] = [
    { pagina: `${SETTINGS}/{aba}`, base: SETTINGS, reserva: SETTINGS, titulo: PAGE_TITLES.settings, escopo: "empresa", abas: SETTINGS_TABS },
    ...Object.entries(SETTINGS_SUB_TABS).map<TabRouteGroup>(([tab, abas]) => ({
        pagina: `${SETTINGS}/{aba}/{secao}`,
        base: `${SETTINGS}/${tab}`,
        reserva: `${SETTINGS}/${tab}`,
        titulo: `${PAGE_TITLES.settings} › ${SETTINGS_SUB_LABEL(tab)}`,
        escopo: "empresa",
        abas: abas ?? [],
    })),
]

/** Rotas do catálogo geradas pelas abas, na ordem dos grupos. */
export const TAB_GUIDE_ROUTES: readonly GuideRouteDef[] = TAB_ROUTE_GROUPS.flatMap((group) =>
    group.abas.map((tab) => ({ padrao: `${group.base}/${tab.id}`, titulo: `${group.titulo} › ${tab.label}`, escopo: group.escopo })),
)

const RESERVA = new Map<string, string>(TAB_ROUTE_GROUPS.flatMap((group) => group.abas.map((tab) => [`${group.base}/${tab.id}`, group.reserva] as const)))

/**
 * Padrão e suas reservas, da aba para a tela: `/{empresa}/configuracoes/whatsapp/templates` →
 * [`…/whatsapp/templates`, `…/whatsapp`, `/{empresa}/configuracoes`]. Padrão que não é aba volta só ele.
 */
export function guideRouteChain(padrao: string): string[] {
    const chain = [padrao]
    let current = RESERVA.get(padrao)
    while (current && !chain.includes(current)) {
        chain.push(current)
        current = RESERVA.get(current)
    }
    return chain
}
