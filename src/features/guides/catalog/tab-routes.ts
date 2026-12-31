import { PERFIX_TABS } from "@/features/perfix/constants"
import type { ScreenTab } from "@/features/layout/tabs/screen-tabs"
import { PAGE_TITLES } from "@/features/layout/page-titles"
import { SETTINGS_SUB_TABS, SETTINGS_TABS } from "@/features/settings/tabs"
import { PORTFOLIO_SCREEN_TABS } from "@/features/portfolio/constants"
import { PORTFOLIOS_SCREEN_TABS } from "@/features/portfolios/constants"
import {marketingTabs} from "@/features/marketing/dashboard/schemas"
import { DASHBOARD_TABS } from "@/features/dashboard/schemas"
import { TAB_LABEL, TAB_PERMISSION } from "@/features/dashboard/utils/tabs"
import { COMPANY_TABS, OWN_BRANCHES_READ_KEYS } from "@/features/companies/constants"
import { CLIENT_PAGE_SCREEN_TABS } from "@/features/clients/constants"
import { PRODUCT_SCREEN_TABS } from "@/features/products/constants"
import { PROFILE_SCREEN_TABS } from "@/features/users/profile-tabs"
import { AI_PROVIDER_TAB_LABELS, AI_PROVIDER_TABS, AI_TAB_LABELS, AI_TABS } from "@/features/ai/constants"
import { STORAGE_TABS } from "@/features/storage/constants"
import { META_TABS } from "@/features/integrations/components/meta/meta-tabs"
import { ENGRAMIND_TABS } from "@/features/engramind/constants"
// Definição pura do módulo Autenticação (nunca a entrada `/react`): o catálogo é servidor.
import { AUTH_TABS } from "@nandobfer/integracoes/auth"
import { COURSE_LIST_SCREEN_TABS } from "@/features/learning/utils/course-filters"
import { COURSE_SCREEN_TABS } from "@/features/learning/constants"
import { ROLE_FORM_SCREEN_TABS } from "@/features/roles/utils/role-tabs"
import { ASSISTANT_PATH, ASSISTANT_SECTIONS } from "@/features/assistant/constants"
import { AI_PATH, CLASSIFICADOR_AI_FEATURES } from "@/features/ai/constants"
import { LANDING_PATH, LANDING_TABS } from "@/features/integrations/components/landing/landing-form"
import { CLASSIFICADOR_FEATURE_COPY } from "@/features/ai/constants"
import { GARIMPEIRO_GLOBAL_TAB_LABELS, GARIMPEIRO_GLOBAL_TABS } from "@/features/garimpeiro/constants"
import { AI_PROVIDERS } from "@/lib/ai/providers"
import { INTEGRATIONS_BASE_PATH, integrationPath, type IntegrationId } from "@/lib/integrations/catalog"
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

/**
 * Abas de uma integração (`/administracao/integracoes/{id}/<aba>`). Todas dividem a mesma página `[aba]`, e o guia da
 * aba é o da integração: `reserva` é o guia da integração.
 */
const integrationScreen = (id: string, nome: string, abas: readonly ScreenTab[]): TabRouteGroup => ({
    pagina: `${INTEGRATIONS_BASE_PATH}/{id}/{aba}`,
    // Caminho da integração (o próprio da biblioteca quando houver: "Agentes" em `ia`, provedores em `provedores-ia/<slug>`).
    base: integrationPath(id as IntegrationId),
    reserva: `${INTEGRATIONS_BASE_PATH}/{id}`,
    titulo: nome,
    escopo: "global",
    abas,
})

const ASSISTANT_SECTION_LABELS: Record<(typeof ASSISTANT_SECTIONS)[number], string> = { geral: "Geral", ferramentas: "Ferramentas", mcps: "MCPs", skills: "Skills", memorias: "Memórias" }

const INTEGRATION_TAB_ROUTES: readonly TabRouteGroup[] = [
    integrationScreen("ai", "Agentes", AI_TABS.map((id) => ({ id, label: AI_TAB_LABELS[id] }))),
    ...AI_PROVIDERS.map((provider) => integrationScreen(provider.integrationId, provider.name, AI_PROVIDER_TABS.map((id) => ({ id, label: AI_PROVIDER_TAB_LABELS[id] })))),
    integrationScreen("storage_s3", "Storage S3", STORAGE_TABS),
    integrationScreen("engramind", "Engramind", ENGRAMIND_TABS),
    integrationScreen("perfix", "Perfix", PERFIX_TABS),
    // Autenticação (ZC-78): Geral, Google e Esqueci minha senha.
    integrationScreen("auth", "Autenticação", AUTH_TABS),
    integrationScreen("meta", "Meta", META_TABS),
    // Landing Page: a integração não tem abas, e as partes da página ficam no caminho dela (`/integracoes/landing/rodape`).
    { pagina: `${INTEGRATIONS_BASE_PATH}/{id}/{aba}`, base: LANDING_PATH, reserva: `${INTEGRATIONS_BASE_PATH}/{id}`, titulo: "Landing Page", escopo: "global", abas: LANDING_TABS.map(({ value, label }) => ({ id: value, label })) },
]

/** Abas dentro de uma aba de integração (`/administracao/integracoes/ia/assistente/<secao>`): seções e subagentes. */
const nestedIntegrationScreen = (base: string, titulo: string, abas: readonly ScreenTab[]): TabRouteGroup => ({
    pagina: `${INTEGRATIONS_BASE_PATH}/{id}/{aba}/{secao}`,
    base,
    reserva: base,
    titulo,
    escopo: "global",
    abas,
})

const NESTED_INTEGRATION_TAB_ROUTES: readonly TabRouteGroup[] = [
    nestedIntegrationScreen(ASSISTANT_PATH, "Agentes › Agente Assistente", ASSISTANT_SECTIONS.map((id) => ({ id, label: ASSISTANT_SECTION_LABELS[id] }))),
    nestedIntegrationScreen(`${AI_PATH}/agente-classificador`, "Agentes › Agente Classificador", CLASSIFICADOR_AI_FEATURES.map((id) => ({ id, label: CLASSIFICADOR_FEATURE_COPY[id].label }))),
    nestedIntegrationScreen(`${AI_PATH}/agente-garimpeiro`, "Agentes › Agente Garimpeiro", GARIMPEIRO_GLOBAL_TABS.map((id) => ({ id, label: GARIMPEIRO_GLOBAL_TAB_LABELS[id] }))),
]

/** Grupos das seções dentro de uma aba de integração (assistente e classificador), somados aos das integrações. */
const ALL_INTEGRATION_TAB_ROUTES: readonly TabRouteGroup[] = [...INTEGRATION_TAB_ROUTES, ...NESTED_INTEGRATION_TAB_ROUTES]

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
    companyScreen("/marketing",PAGE_TITLES.marketing,marketingTabs.map(t=>({...t,permissoes:["marketing.view","funnel.view"]}))),
    companyScreen("/dashboard", PAGE_TITLES.dashboard, DASHBOARD_TABS.map((id) => ({ id, label: TAB_LABEL[id], permissoes: [TAB_PERMISSION[id]] }))),
    companyScreen("/carteira", PAGE_TITLES.portfolio, PORTFOLIO_SCREEN_TABS),
    companyScreen("/carteiras", PAGE_TITLES.portfolios, PORTFOLIOS_SCREEN_TABS),
    companyScreen("/empresa", "Cadastro da empresa", COMPANY_DATA_TABS),
    companyScreen("/clientes/{id}", "Ficha do cliente", CLIENT_PAGE_SCREEN_TABS),
    companyScreen("/produtos/{id}", "Produto", PRODUCT_SCREEN_TABS),
    globalScreen("/administracao/empresas/{id}", "Empresa (administração)", COMPANY_TABS.map(({ id, label }) => ({ id, label }))),
    globalScreen("/perfil", PAGE_TITLES.profile, PROFILE_SCREEN_TABS),
    // Cursos: a lista usa segmentos estáticos (`/administracao/cursos/cursos`), porque a tela do curso ocupa `[slug]`:
    // um grupo por aba, cada um com o seu arquivo de página.
    ...COURSE_LIST_SCREEN_TABS.map<TabRouteGroup>((tab) => ({
        pagina: `/administracao/cursos/${tab.id}`,
        base: "/administracao/cursos",
        reserva: "/administracao/cursos",
        titulo: PAGE_TITLES.learningCourses,
        escopo: "global",
        abas: [tab],
    })),
    globalScreen("/administracao/cursos/{id}", "Curso", COURSE_SCREEN_TABS),
    // Perfis: o formulário novo só tem Geral e Permissões; a edição tem as quatro abas.
    {
        pagina: "/administracao/perfis/{id}/{aba}",
        base: "/administracao/perfis/{id}",
        reserva: "/administracao/perfis/{id}",
        titulo: "Perfil",
        escopo: "global",
        abas: ROLE_FORM_SCREEN_TABS,
    },
    {
        pagina: "/administracao/perfis/novo/{aba}",
        base: "/administracao/perfis/novo",
        reserva: "/administracao/perfis/novo",
        titulo: "Novo perfil",
        escopo: "global",
        abas: ROLE_FORM_SCREEN_TABS.filter((tab) => tab.id === "geral" || tab.id === "permissoes"),
    },
    ...ALL_INTEGRATION_TAB_ROUTES
]

/**
 * Rotas do catálogo geradas pelas abas, na ordem dos grupos. A lista de Cursos declara `{aba}` como literal para casar
 * com o arquivo `cursos/cursos|page.tsx`; nas demais, o grupo expande em `base/<aba>`.
 */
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
