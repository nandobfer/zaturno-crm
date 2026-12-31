import {
    Bell,
    Building,
    ChartColumn,
    Database,
    Handshake,
    Megaphone,
    Warehouse,
    Briefcase,
    CalendarDays,
    ListChecks,
    MapPinned,
    Building2,
    Contact,
    Gauge,
    FolderKanban,
    GraduationCap,
    Home,
    KanbanSquare,
    LayoutDashboard,
    MessageSquare,
    Package,
    Award,
    Plug,
    ScrollText,
    Send,
    Settings,
    ShieldCheck,
    Sun,
    Tag,
    TrendingUp,
    Users,
} from "lucide-react"
import { INTEGRATION_VIEW_KEYS } from "@/lib/integrations/catalog"
import type { PermissionKey } from "@/lib/permissions/catalog"
import { PAGE_TITLES } from "./page-titles"
import type { NavAreaDef, NavBadgeKey, NavFeatures, NavItemDef, NavSectionDef } from "./types"
import { APP_HOME_PATH } from "@/lib/auth/paths"

/** Seção do menu que só aparece com o Agente Classificador ligado. */
export const CLASSIFICADOR_NAV_SECTION = "classificador"

/** Áreas do menu da empresa (#188), na ordem do seletor. Área sem item liberado não aparece. */
export const COMPANY_AREAS: readonly NavAreaDef[] = [
    { id: "vendas", label: "Vendas", icon: Handshake },
    { id: "marketing", label: "Marketing", icon: Megaphone },
    { id: "gestao", label: "Gestão", icon: ChartColumn },
    { id: "cadastros", label: "Cadastros", icon: Database },
    { id: "empresa", label: "Empresa", icon: Building },
]

/** Navegação da área da EMPRESA (`/{slug}/...`), em seções agrupadas por área (#188). */
export const COMPANY_NAV: readonly NavSectionDef[] = [
    {
        id: "inicio",
        area: "vendas",
        items: [
            { href: "/meu-dia", label: "Meu dia", title: PAGE_TITLES.myDay, icon: Sun, requires: ["my_day.view"] },
            { href: "/dashboard", label: "Dashboard", title: PAGE_TITLES.dashboard, icon: LayoutDashboard, requires: ["dashboard.view"] },
            { href: "/alertas", label: "Alertas", title: PAGE_TITLES.alerts, icon: Bell, requires: ["alerts.view"], badge: "alerts" },
        ],
    },
    {
        id: "vendas",
        label: "Vendas",
        area: "vendas",
        items: [
            { href: "/carteira", label: "Minha carteira", title: PAGE_TITLES.portfolio, icon: Briefcase, requires: ["clients.portfolio"] },
            { href: "/tarefas", label: "Tarefas", title: PAGE_TITLES.tasks, icon: ListChecks, requires: ["agenda.own"] },
            { href: "/agenda", label: "Agenda", title: PAGE_TITLES.agenda, icon: CalendarDays, requires: ["agenda.own"] },
            { href: "/funil", label: "Funil", title: PAGE_TITLES.funnel, icon: KanbanSquare, requires: ["funnel.view"], badge: "leads" },
            { href: "/visitas", label: "Visitas", title: PAGE_TITLES.visits, icon: MapPinned, requires: ["visits.view"], feature: "visits" },
            { href: "/atendimento", label: "Atendimento", title: PAGE_TITLES.conversations, icon: MessageSquare, requires: ["conversations.view"], badge: "unread" },
        ],
    },
    {
        id: "marketing",
        label: "Marketing",
        area: "marketing",
        items: [
            {href:"/marketing",label:"Marketing",title:PAGE_TITLES.marketing,icon:Megaphone,requires:["marketing.view","funnel.view"]},
            { href: "/campanhas", label: "Campanhas", title: PAGE_TITLES.campaigns, icon: Send, requires: ["campaigns.view"] },
            { href: "/ofertas", label: "Ofertas", title: PAGE_TITLES.offers, icon: Tag, requires: ["offers.view"] },
        ],
    },
    {
        // Só com o Agente Classificador ligado na empresa (o `CompanyShell` tira a seção quando desligado).
        id: CLASSIFICADOR_NAV_SECTION,
        label: "Agente Classificador",
        area: "marketing",
        items: [
            { href: "/classificador/oportunidades", label: "Oportunidades", title: PAGE_TITLES.opportunities, icon: Award, requires: ["classificador.opportunities"] },
            { href: "/classificador/resultado", label: "Resultado", title: PAGE_TITLES.indicationResults, icon: TrendingUp, requires: ["classificador.results"] },
        ],
    },
    {
        id: "gestao",
        label: "Gestão",
        area: "gestao",
        items: [{ href: "/carteiras", label: "Carteiras", title: PAGE_TITLES.portfolios, icon: FolderKanban, requires: ["portfolios.view"] }],
    },
    {
        id: "cadastros",
        label: "Cadastros",
        area: "cadastros",
        items: [
            { href: "/produtos", label: "Produtos", title: PAGE_TITLES.products, icon: Package, requires: ["products.view"] },
            { href: "/estoque", label: "Estoque", title: PAGE_TITLES.stock, icon: Warehouse, requires: ["stock.view"], feature: "stock" },
            { href: "/clientes", label: "Clientes", title: PAGE_TITLES.clients, icon: Contact, requires: ["clients.view"] },
            { href: "/empresa", label: "Empresa", title: PAGE_TITLES.companyData, icon: Building2, requires: ["company.data.view", "company.branches.edit", "company.branches.import"] },
            { href: "/usuarios", label: "Usuários", title: PAGE_TITLES.companyUsers, icon: Users, requires: ["company.users.view"] },
            { href: "/perfis", label: "Perfis", title: PAGE_TITLES.companyRoles, icon: ShieldCheck, requires: ["company.roles.view"] },
        ],
    },
    {
        id: "empresa",
        label: "Empresa",
        area: "empresa",
        items: [
            { href: "/configuracoes", label: "Configurações", title: PAGE_TITLES.settings, icon: Settings, requires: ["settings.datasources.view", "settings.clientprofile.view", "settings.products.view", "settings.dashboards.view", "settings.goals.view", "settings.audiences.edit", "settings.alerts.view", "settings.portfolio.view", "settings.sales.view", "sales_agent.configure", "classificador.configure", "garimpeiro.view"] },
            // Plano da empresa e consumo (ZC-12), logo abaixo de Configurações.
            { href: "/meu-plano", label: "Meu plano", title: PAGE_TITLES.myPlan, icon: Gauge, requires: ["company_plan.view"] },
        ],
    },
]

/** Navegação da ADMINISTRAÇÃO global (`/administracao/...`). */
export const ADMIN_NAV: readonly NavSectionDef[] = [
    {
        id: "administracao",
        label: "Administração",
        items: [
            { href: "/administracao/empresas", label: "Empresas", title: PAGE_TITLES.companies, icon: Building2, requires: ["companies.view"] },
            { href: "/administracao/usuarios", label: "Usuários", title: PAGE_TITLES.users, icon: Users, requires: ["users.view"] },
            { href: "/administracao/perfis", label: "Perfis", title: PAGE_TITLES.roles, icon: ShieldCheck, requires: ["roles.view"] },
            { href: "/administracao/cursos", label: "Cursos", title: PAGE_TITLES.learningCourses, icon: GraduationCap, requires: ["learning.manage"] },
            { href: "/administracao/integracoes", label: "Integrações", title: PAGE_TITLES.integrations, icon: Plug, requires: INTEGRATION_VIEW_KEYS },
            { href: "/administracao/auditoria", label: "Auditoria", title: PAGE_TITLES.audit, icon: ScrollText, requires: ["audit.view"] },
        ],
    },
]

export function flattenNav(sections: readonly NavSectionDef[]): readonly NavItemDef[] {
    return sections.flatMap((section) => section.items)
}

export const COMPANY_NAV_ITEMS: readonly NavItemDef[] = flattenNav(COMPANY_NAV)
export const ADMIN_NAV_ITEMS: readonly NavItemDef[] = flattenNav(ADMIN_NAV)

/** Primeira tela da administração que a pessoa acessa (atalho "Administração"), ou `null` sem acesso a nenhuma. */
export function adminHomeHref(canAny: (keys: readonly PermissionKey[]) => boolean): string | null {
    return ADMIN_NAV_ITEMS.find((item) => !item.requires || canAny(item.requires))?.href ?? null
}

/**
 * Perfil de administrador: acessa alguma tela da administração (o mesmo critério do atalho "Administração").
 * Decide o destino do início (#12: o administrador começa sempre no hub).
 */
export function hasAdminAccess(canAny: (keys: readonly PermissionKey[]) => boolean): boolean {
    return adminHomeHref(canAny) !== null
}

/**
 * Menu único fora de um CRM (#12), igual no hub, na administração e no "Meu perfil": Início (`/inicio`), Empresas (um
 * item por CRM acessível, com o logo da empresa ou, sem logo, o ícone do cadastro, ZC-22; some sem empresas) e
 * Administração (os itens de `ADMIN_NAV`, filtrados pela permissão no menu; some sem acesso a nenhuma tela dela).
 * A seção mantém o id `crms` (chave da preferência aberta/fechada salva no navegador).
 */
export function buildGlobalNav(companies: readonly GlobalNavCompany[]): NavSectionDef[] {
    return [
        { id: "inicio", items: [{ href: APP_HOME_PATH, label: "Início", title: PAGE_TITLES.home, icon: Home }] },
        {
            id: "crms",
            label: "Empresas",
            items: companies.map((company) => ({
                href: `/${company.slug}`,
                label: company.nome,
                title: company.nome,
                icon: Building2,
                company: { logoUrl: company.logoUrl ?? null, icone: company.icone },
            })),
        },
        ...ADMIN_NAV,
    ]
}

export interface GlobalNavCompany {
    slug: string
    nome: string
    icone?: string
    logoUrl?: string | null
}

/** Tira os itens de recursos que a empresa não usa (ex.: Estoque sem fonte de estoque). */
export function withFeatures(sections: readonly NavSectionDef[], features: NavFeatures): NavSectionDef[] {
    return sections.map((section) => ({ ...section, items: section.items.filter((item) => !item.feature || features[item.feature]) }))
}

/**
 * Seções visíveis: itens filtrados pela permissão (OR) e seções que ficaram vazias escondidas.
 */
export function canOpenItem(item:NavItemDef,canAny:(keys:readonly PermissionKey[])=>boolean){return !item.requires||(item.href==='/marketing'?item.requires.every(key=>canAny([key])):canAny(item.requires))}
export function visibleSections(sections: readonly NavSectionDef[], canAny: (keys: readonly PermissionKey[]) => boolean): NavSectionDef[] {
    return sections
        .map((section) => ({ ...section, items: section.items.filter((item) => canOpenItem(item,canAny)) }))
        .filter((section) => section.items.length > 0)
}

const badgeNumber = new Intl.NumberFormat("pt-BR")

/** Texto visível do contador: número em pt-BR, acima de `max` mostra "99+". */
export function formatBadge(count: number, max = 99): string {
    return count > max ? `${badgeNumber.format(max)}+` : badgeNumber.format(count)
}

/** Texto do contador para leitor de tela ("3 conversas não lidas", não só "3"). */
export function badgeLabel(key: NavBadgeKey, count: number): string {
    const n = badgeNumber.format(count)
    if (key === "unread") return count === 1 ? `${n} conversa não lida` : `${n} conversas não lidas`
    if (key === "alerts") return count === 1 ? `${n} alerta aberto` : `${n} alertas abertos`
    return count === 1 ? `${n} lead novo` : `${n} leads novos`
}

export function isActiveHref(pathname: string, href: string): boolean {
    return pathname === href || pathname.startsWith(`${href}/`)
}

/** Item da página aberta: o de caminho mais próximo (prefixo mais longo), para só um ficar ativo. */
export function activeItem(sections: readonly NavSectionDef[], basePath: string, pathname: string): NavItemDef | undefined {
    let best: NavItemDef | undefined
    for (const item of flattenNav(sections)) {
        if (isActiveHref(pathname, `${basePath}${item.href}`) && (!best || item.href.length > best.href.length)) best = item
    }
    return best
}

/** Áreas com ao menos um item visível, na ordem declarada. */
export function visibleAreas(areas: readonly NavAreaDef[], visible: readonly NavSectionDef[]): NavAreaDef[] {
    const used = new Set(visible.map((section) => section.area))
    return areas.filter((area) => used.has(area.id))
}
