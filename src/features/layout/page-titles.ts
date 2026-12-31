/**
 * Títulos das telas: fonte única do título da página (`h1`), do caminho do topo (`title` do menu)
 * e da aba do navegador (`metadata.title`, com o sufixo do template do layout raiz). Maiúscula só
 * na primeira palavra e nos nomes próprios. O menu lateral usa o nome curto (`label`).
 */
export const PAGE_TITLES = {
    home: "Início",
    profile: "Meu perfil",
    marketing:"Marketing",
    dashboard: "Dashboard",
    alerts: "Alertas",
    myDay: "Meu dia",
    visits: "Visitas",
    funnel: "Funil de cotações",
    portfolio: "Minha carteira",
    portfolios: "Carteiras",
    tasks: "Tarefas",
    agenda: "Agenda",
    conversations: "Atendimento",
    campaigns: "Campanhas",
    products: "Produtos",
    stock: "Estoque",
    offers: "Ofertas",
    clients: "Clientes",
    companyData: "Empresa",
    companyUsers: "Usuários da empresa",
    companyRoles: "Perfis da empresa",
    opportunities: "Oportunidades",
    indicationResults: "Resultado das indicações",
    settings: "Configurações",
    myPlan: "Meu plano",
    planCatalog: "Planos",
    companies: "Empresas",
    users: "Usuários",
    roles: "Cadastro de perfis",
    learningCourses: "Cursos",
    learning: "Aprender",
    myLearning: "Meu aprendizado",
    integrations: "Integrações",
    audit: "Trilha de auditoria",
    notFound: "Página não encontrada",
} as const

export type PageTitleKey = keyof typeof PAGE_TITLES

/** Nome da plataforma na aba do navegador: "{Título} · Zaturno"; sem título, só "Zaturno" (#187). */
export const APP_TITLE_SUFFIX = "Zaturno"

/** Template do `metadata.title` do layout raiz: as páginas declaram só o título. */
export const TITLE_TEMPLATE = `%s · ${APP_TITLE_SUFFIX}`

export function formatPageTitle(name: string): string {
    return `${name} · ${APP_TITLE_SUFFIX}`
}
