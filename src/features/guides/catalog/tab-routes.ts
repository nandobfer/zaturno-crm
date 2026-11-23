import type { ScreenTab } from "@/features/layout/tabs/screen-tabs"
import { PAGE_TITLES } from "@/features/layout/page-titles"
import { SETTINGS_SUB_TABS, SETTINGS_TABS } from "@/features/settings/tabs"
import { PORTFOLIO_SCREEN_TABS } from "@/features/portfolio/constants"
import { PORTFOLIOS_SCREEN_TABS } from "@/features/portfolios/constants"
import { DASHBOARD_TABS } from "@/features/dashboard/schemas"
import { TAB_LABEL, TAB_PERMISSION } from "@/features/dashboard/utils/tabs"
import { COMPANY_TABS, OWN_BRANCHES_READ_KEYS } from "@/features/companies/constants"
import { CLIENT_PAGE_SCREEN_TABS } from "@/features/clients/constants"
import { PRODUCT_SCREEN_TABS } from "@/features/products/constants"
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

/** Tela global com uma aba no caminho: `<base>/{aba}` (com `{id}` quando a tela é de um item). */
const globalScreen = (base: string, titulo: string, abas: readonly ScreenTab[]): TabRouteGroup => ({ pagina: `${base}/{aba}`, base, reserva: base, titulo, escopo: "global", abas })

const COMPANY_DATA_TABS: readonly ScreenTab[] = COMPANY_TABS.map(({ id, label }) => ({
    id,
    label,
    permissoes: id === "dados" || id === "tema" ? ["company.data.view"] : OWN_BRANCHES_READ_KEYS,
}))

/** Tela de empresa com uma aba no caminho: `/{empresa}<path>/{aba}`. */
const companyScreen = (path: string, titulo: string, abas: readonly ScreenTab[]): TabRouteGroup => {
    const base = `/{empresa}${path}`
    return { pagina: `${base}/{aba}`, base, reserva: base, titulo, escopo: "empresa", abas }
}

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
    companyScreen("/dashboard", PAGE_TITLES.dashboard, DASHBOARD_TABS.map((id) => ({ id, label: TAB_LABEL[id], permissoes: [TAB_PERMISSION[id]] }))),
    companyScreen("/carteira", PAGE_TITLES.portfolio, PORTFOLIO_SCREEN_TABS),
    companyScreen("/carteiras", PAGE_TITLES.portfolios, PORTFOLIOS_SCREEN_TABS),
    companyScreen("/empresa", "Cadastro da empresa", COMPANY_DATA_TABS),
    companyScreen("/clientes/{id}", "Ficha do cliente", CLIENT_PAGE_SCREEN_TABS),
    companyScreen("/produtos/{id}", "Produto", PRODUCT_SCREEN_TABS),
    globalScreen("/administracao/empresas/{id}", "Empresa (administração)", COMPANY_TABS.map(({ id, label }) => ({ id, label })))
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
