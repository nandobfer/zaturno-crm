import { APP_HOME_PATH } from "@/lib/auth/paths"
import { PAGE_TITLES } from "@/features/layout/page-titles"
import { TAB_GUIDE_ROUTES } from "./tab-routes"

/**
 * Catálogo das rotas autenticadas que podem ter guia (ZC-24): só as telas onde o shell, e portanto o FAB do agente
 * assistente, é montado. O segmento da empresa vira `{empresa}` e os segmentos dinâmicos viram `{id}`. Telas públicas,
 * entrada, `/aprender` (sem FAB), redirecionamentos e catch-alls ficam de fora.
 *
 * O teste `__tests__/features/guides/catalog.test.ts` compara este catálogo com os `page.tsx` reais: toda rota
 * autenticada nova precisa entrar aqui (regra do `AGENTS.md`). As abas com caminho próprio (`[aba]`, ZC-27) entram
 * pelos grupos de `tab-routes.ts`, uma rota por aba.
 */
export interface GuideRouteDef {
    padrao: string
    titulo: string
    escopo: "empresa" | "global"
}

export const COMPANY_SEGMENT = "{empresa}"
export const DYNAMIC_SEGMENT = "{id}"

const company = (path: string, titulo: string): GuideRouteDef => ({ padrao: `/${COMPANY_SEGMENT}${path}`, titulo, escopo: "empresa" })
const global = (padrao: string, titulo: string): GuideRouteDef => ({ padrao, titulo, escopo: "global" })

export const GUIDE_ROUTES: readonly GuideRouteDef[] = [
    company("/meu-dia", PAGE_TITLES.myDay),
    company("/marketing",PAGE_TITLES.marketing),
    company("/dashboard", PAGE_TITLES.dashboard),
    company("/alertas", PAGE_TITLES.alerts),
    company("/carteira", PAGE_TITLES.portfolio),
    company("/tarefas", PAGE_TITLES.tasks),
    company("/agenda", PAGE_TITLES.agenda),
    company("/funil", PAGE_TITLES.funnel),
    company("/funil/{id}", "Ficha do cliente no funil"),
    company("/visitas", PAGE_TITLES.visits),
    company("/atendimento", PAGE_TITLES.conversations),
    company("/campanhas", PAGE_TITLES.campaigns),
    company("/campanhas/nova", "Nova campanha"),
    company("/campanhas/{id}", "Campanha"),
    company("/campanhas/{id}/clientes", "Clientes da campanha"),
    company("/campanhas/{id}/envios", "Envios da campanha"),
    company("/ofertas", PAGE_TITLES.offers),
    company("/ofertas/nova", "Nova oferta"),
    company("/ofertas/{id}", "Oferta"),
    company("/classificador/oportunidades", PAGE_TITLES.opportunities),
    company("/classificador/resultado", PAGE_TITLES.indicationResults),
    company("/carteiras", PAGE_TITLES.portfolios),
    company("/produtos", PAGE_TITLES.products),
    company("/produtos/novo", "Novo produto"),
    company("/produtos/{id}", "Produto"),
    company("/estoque", PAGE_TITLES.stock),
    company("/clientes", PAGE_TITLES.clients),
    company("/clientes/{id}", "Ficha do cliente"),
    company("/empresa", "Cadastro da empresa"),
    company("/usuarios", PAGE_TITLES.companyUsers),
    company("/perfis", PAGE_TITLES.companyRoles),
    company("/perfis/novo", "Novo perfil da empresa"),
    company("/perfis/{id}", "Perfil da empresa"),
    company("/configuracoes", PAGE_TITLES.settings),
    company("/configuracoes/whatsapp/templates/novo", "Novo template do WhatsApp"),
    company("/configuracoes/whatsapp/templates/{id}", "Template do WhatsApp"),
    company("/meu-plano", PAGE_TITLES.myPlan),
    company("/meu-plano/planos", PAGE_TITLES.planCatalog),
    global(APP_HOME_PATH, PAGE_TITLES.home),
    global("/perfil", PAGE_TITLES.profile),
    global("/assinar", "Assinar um plano"),
    global("/administracao/empresas", PAGE_TITLES.companies),
    global("/administracao/empresas/{id}", "Empresa (administração)"),
    global("/administracao/usuarios", PAGE_TITLES.users),
    global("/administracao/usuarios/cadastrar-em-lote", "Cadastrar usuários em lote"),
    global("/administracao/perfis", PAGE_TITLES.roles),
    global("/administracao/perfis/novo", "Novo perfil"),
    global("/administracao/perfis/{id}", "Perfil"),
    global("/administracao/cursos", PAGE_TITLES.learningCourses),
    global("/administracao/cursos/{id}", "Curso"),
    global("/administracao/integracoes", PAGE_TITLES.integrations),
    global("/administracao/integracoes/ia", "Agentes"),
    global("/administracao/integracoes/provedores-ia", "Provedores de IA"),
    global("/administracao/integracoes/{id}", "Integração"),
    global("/administracao/auditoria", PAGE_TITLES.audit),
    ...TAB_GUIDE_ROUTES,
]

const BY_PATTERN = new Map(GUIDE_ROUTES.map((route) => [route.padrao, route]))

export function guideRouteByPattern(padrao: string): GuideRouteDef | undefined {
    return BY_PATTERN.get(padrao)
}

export function isGuideRoutePattern(padrao: string): boolean {
    return BY_PATTERN.has(padrao)
}

/** Caminho real de um padrão com o slug da empresa: `/{empresa}/dashboard` + `acme` → `/acme/dashboard`. */
export function routeHref(padrao: string, slug: string | null, complemento?: string | null): string | null {
    if (padrao.includes(DYNAMIC_SEGMENT)) return null
    let path = padrao
    if (padrao.startsWith(`/${COMPANY_SEGMENT}`)) {
        if (!slug) return null
        path = padrao.replace(COMPANY_SEGMENT, slug)
    }
    return `${path}${complemento ?? ""}`
}
