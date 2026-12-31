import type { PermissionKey } from "@/lib/permissions/catalog"
import { ADMIN_NAV, COMPANY_AREAS, COMPANY_NAV } from "@/features/layout/navigation"
import { APP_HOME_PATH } from "@/lib/auth/paths"
import { INTEGRATION_VIEW_KEYS } from "@/lib/integrations/catalog"
import { TAB_LABEL, TAB_PERMISSION } from "@/features/dashboard/utils/tabs"
import type { DashboardTab } from "@/features/dashboard/schemas"
import { COMPANY_TABS, OWN_BRANCHES_READ_KEYS } from "@/features/companies/constants"
import type { NavSectionDef } from "@/features/layout/types"
import { guideRouteChain } from "./tab-routes"

/**
 * Catálogo dos elementos destacáveis (ZC-24): fonte única do realce nos guias, do modo de seleção do editor, da
 * validação na publicação e das ferramentas do agente. No DOM, cada elemento leva `data-guide="<id>"` por
 * `guideTarget(id)`. `rota` é o padrão da tela (`/{empresa}/dashboard`) ou um shell, quando o elemento está em toda
 * tela daquela moldura (menu, botão do assistente). `abridor` é o elemento que revela este quando ele está escondido
 * (aba, seção ou área do menu, gaveta no celular); a resolução segue a cadeia.
 *
 * Página nova com elementos que valem destaque: marque-os com `guideTarget(...)` e registre-os aqui (`AGENTS.md`).
 */
export type GuideTargetScope = "shell:empresa" | "shell:global" | "shell"

export interface GuideTargetDef {
    id: string
    rota: string | GuideTargetScope
    /** Caminho legível: "Dashboard › aba Resultados". */
    caminho: string
    /** Basta uma (OR). Sem a permissão, o passo fica só com o texto e nada é registrado como ausente. */
    permissoes?: readonly PermissionKey[]
    abridor?: string
}

export const GUIDE_ATTRIBUTE = "data-guide"

const DASHBOARD = "/{empresa}/dashboard"
const COMPANY_DATA = "/{empresa}/empresa"
const FUNNEL = "/{empresa}/funil"
const COMPANY_ROLES = "/{empresa}/perfis"
// R1 (ZC-47): os números da Meta ficam na aba Meta API (`/whatsapp/meta`); WhatsApp Web em `/whatsapp/web`.
const WHATSAPP_NUMBERS = "/{empresa}/configuracoes/whatsapp/meta"
const WHATSAPP_COSTS = "/{empresa}/configuracoes/whatsapp/custos"
const WHATSAPP_WEB = "/{empresa}/configuracoes/whatsapp/web"
const CLIENTS = "/{empresa}/clientes"
const GARIMPEIRO = "/{empresa}/configuracoes/garimpeiro"
const MARKETING = "/{empresa}/configuracoes/marketing"
const MARKETING_SITES = "/{empresa}/configuracoes/marketing/sites"
const MARKETING_GOOGLE = "/{empresa}/configuracoes/marketing/google-ads"
const MARKETING_LINKS = "/{empresa}/configuracoes/marketing/links"
const MARKETING_CONVERSIONS = "/{empresa}/configuracoes/marketing/conversoes"
const MARKETING_META_ADS = "/{empresa}/configuracoes/marketing/meta-ads"
const MARKETING_LEAD_ADS = "/{empresa}/configuracoes/marketing/formularios-meta"
const MARKETING_META = "/{empresa}/configuracoes/marketing/meta-whatsapp"
const MARKETING_POLICY = "/administracao/integracoes/{id}"
const AI_COSTS = "/administracao/integracoes/ia/custos"

export function menuItemGuideId(href: string): string {
    return `menu.item.${href.replace(/^\//, "").replaceAll("/", "-")}`
}
export const menuSectionGuideId = (id: string) => `menu.secao.${id}`
export const menuAreaGuideId = (id: string) => `menu.area.${id}`
export const dashboardTabGuideId = (tab: string) => `dashboard.aba.${tab}`
export const companyTabGuideId = (tab: string) => `empresa.aba.${tab}`
export const MENU_OPEN_GUIDE_ID = "menu.abrir"

function navTargets(sections: readonly NavSectionDef[], scope: GuideTargetScope, root: string): GuideTargetDef[] {
    const areaLabel = (id?: string) => COMPANY_AREAS.find((area) => area.id === id)?.label
    return sections.flatMap((section) => {
        const area = section.area ? menuAreaGuideId(section.area) : undefined
        const sectionOpener = area ?? MENU_OPEN_GUIDE_ID
        const prefix = [root, areaLabel(section.area) && `área ${areaLabel(section.area)}`, section.label && `seção ${section.label}`].filter(Boolean).join(" › ")
        const header: GuideTargetDef[] = section.label
            ? [{ id: menuSectionGuideId(section.id), rota: scope, caminho: `${prefix}`, abridor: sectionOpener }]
            : []
        const items = section.items.map<GuideTargetDef>((item) => ({
            id: menuItemGuideId(item.href),
            rota: scope,
            caminho: `${prefix} › ${item.label}`,
            permissoes: item.requires,
            abridor: section.label ? menuSectionGuideId(section.id) : sectionOpener,
        }))
        return [...header, ...items]
    })
}

const DASHBOARD_TABS = Object.keys(TAB_PERMISSION) as DashboardTab[]

export const GUIDE_TARGETS: readonly GuideTargetDef[] = [
    // Moldura (toda tela logada).
    { id: MENU_OPEN_GUIDE_ID, rota: "shell", caminho: "Barra superior › botão Abrir menu (celular)" },
    { id: "assistente.fab", rota: "shell", caminho: "Botão do agente assistente" },
    { id: "assistente.ferramentas.busca", rota: "/administracao/integracoes/ia", caminho: "Integrações › Agentes › Agente Assistente › aba Ferramentas › busca", permissoes: ["integrations.ai.view"] },
    ...COMPANY_AREAS.map<GuideTargetDef>((area) => ({ id: menuAreaGuideId(area.id), rota: "shell:empresa", caminho: `Menu › área ${area.label}`, abridor: MENU_OPEN_GUIDE_ID })),
    ...navTargets(COMPANY_NAV, "shell:empresa", "Menu"),
    { id: menuItemGuideId(APP_HOME_PATH), rota: "shell:global", caminho: "Menu › Início", abridor: MENU_OPEN_GUIDE_ID },
    ...navTargets(ADMIN_NAV, "shell:global", "Menu"),
    // Dashboard.
    {id:"marketing.painel.abas",rota:"/{empresa}/marketing",caminho:"Marketing › abas",permissoes:["marketing.view","funnel.view"]},
    {id:"marketing.painel.filtros",rota:"/{empresa}/marketing",caminho:"Marketing › filtros",permissoes:["marketing.view","funnel.view"]},
    {id:"marketing.painel.indicadores",rota:"/{empresa}/marketing",caminho:"Marketing › indicadores",permissoes:["marketing.view","funnel.view"]},
    {id:"marketing.painel.diagnostico",rota:"/{empresa}/marketing",caminho:"Marketing › diagnostico",permissoes:["marketing.view","funnel.view"]},
    {id:"marketing.painel.reconciliacao",rota:"/{empresa}/marketing",caminho:"Marketing › reconciliacao",permissoes:["marketing.view","funnel.view"]},
    { id: "dashboard.abas", rota: DASHBOARD, caminho: "Dashboard › barra de abas", permissoes: ["dashboard.view"] },
    ...DASHBOARD_TABS.map<GuideTargetDef>((tab) => ({ id: dashboardTabGuideId(tab), rota: DASHBOARD, caminho: `Dashboard › aba ${TAB_LABEL[tab]}`, permissoes: [TAB_PERMISSION[tab]] })),
    { id: "dashboard.filtros", rota: DASHBOARD, caminho: "Dashboard › filtros", permissoes: ["dashboard.view"] },
    { id: "dashboard.painel", rota: DASHBOARD, caminho: "Dashboard › gráficos e indicadores da aba aberta", permissoes: ["dashboard.view"] },
    // Funil (ZC-29): colunas e automações configuráveis.
    { id: "funil.filtro-origem", rota: FUNNEL, caminho: "Funil › Filtros › Origem publicitária", permissoes: ["marketing.view"] },
    { id: "funil.nova-coluna", rota: FUNNEL, caminho: "Funil › botão Nova coluna (fim do kanban)", permissoes: ["funnel.columns.edit"] },
    { id: "funil.automacoes", rota: FUNNEL, caminho: "Funil › botão Configurar automações", permissoes: ["funnel.columns.edit"] },
    { id: "funil.coluna-menu", rota: FUNNEL, caminho: "Funil › menu da coluna (editar, mover, excluir)", permissoes: ["funnel.columns.edit"] },
    // Cadastro da empresa.
    { id: "empresa.abas", rota: COMPANY_DATA, caminho: "Cadastro da empresa › abas", permissoes: ["company.data.view", ...OWN_BRANCHES_READ_KEYS] },
    ...COMPANY_TABS.map<GuideTargetDef>((tab) => ({
        id: companyTabGuideId(tab.id),
        rota: COMPANY_DATA,
        caminho: `Cadastro da empresa › aba ${tab.label}`,
        permissoes: tab.id === "dados" || tab.id === "tema" ? ["company.data.view"] : OWN_BRANCHES_READ_KEYS,
    })),
    // Meu perfil (ZC-80).
    { id: "perfil.excluir-conta", rota: "/perfil/seguranca", caminho: "Meu perfil › aba Segurança › Excluir conta" },
    // Clientes (ZC-43).
    { id: "clientes.novo", rota: CLIENTS, caminho: "Clientes › botão Novo cliente", permissoes: ["clients.edit"] },
    { id: "clientes.importar", rota: CLIENTS, caminho: "Clientes › botão Importar (planilha de clientes e contatos)", permissoes: ["clients.import"] },
    { id: "clientes.filtros", rota: CLIENTS, caminho: "Clientes › busca e filtros", permissoes: ["clients.view"] },
    { id: "clientes.lista", rota: CLIENTS, caminho: "Clientes › lista de clientes", permissoes: ["clients.view"] },
    // Carteiras (ZC-44).
    { id: "clientes.origem-jornada", rota: "/{empresa}/clientes/{id}", caminho: "Ficha do cliente › Origem e jornada", permissoes: ["marketing.view"] },
    { id: "clientes.conversoes", rota: "/{empresa}/clientes/{id}", caminho: "Ficha do cliente › Origem e jornada › Conversões", permissoes: ["marketing.view"] },
    { id: "carteiras.clientes.comprou-produto", rota: "/{empresa}/carteiras/clientes", caminho: "Carteiras › aba Clientes › filtro Comprou o produto", permissoes: ["portfolios.view"] },
    // Perfis da empresa (ZC-26).
    { id: "perfis.novo", rota: COMPANY_ROLES, caminho: "Perfis da empresa › botão Novo perfil", permissoes: ["company.roles.edit"] },
    { id: "perfis.lista", rota: COMPANY_ROLES, caminho: "Perfis da empresa › lista (a ordem é a hierarquia)", permissoes: ["company.roles.view"] },
    { id: "perfis.formulario.abas", rota: `${COMPANY_ROLES}/{id}`, caminho: "Perfil da empresa › abas do formulário", permissoes: ["company.roles.view"] },
    // Números de WhatsApp da empresa (ZC-37).
    { id: "whatsapp.numeros.cadastrar", rota: WHATSAPP_NUMBERS, caminho: "Configurações › WhatsApp › Números da empresa › botão Cadastrar manualmente", permissoes: ["settings.whatsapp.edit"] },
    // Cadastro incorporado da Meta (ZC-81).
    { id: "whatsapp.numeros.conectar_meta", rota: WHATSAPP_NUMBERS, caminho: "Configurações › WhatsApp › Números da empresa › botão Conectar com a Meta", permissoes: ["settings.whatsapp.edit"] },
    { id: "whatsapp.numeros.ativo", rota: WHATSAPP_NUMBERS, caminho: "Configurações › WhatsApp › Números da empresa › interruptor Ativo do número", permissoes: ["settings.whatsapp.view"] },
    { id: "whatsapp.numeros.detalhes", rota: WHATSAPP_NUMBERS, caminho: "Configurações › WhatsApp › Números da empresa › botão Ver detalhes do número", permissoes: ["settings.whatsapp.view"] },
    { id: "whatsapp.canais", rota: WHATSAPP_NUMBERS, caminho: "Configurações › WhatsApp › abas Meta API e WhatsApp Web", permissoes: ["settings.whatsapp.view"] },
    { id: "whatsapp.web.criar", rota: WHATSAPP_WEB, caminho: "Configurações › WhatsApp › WhatsApp Web › botão Nova instância", permissoes: ["settings.whatsapp.edit"] },
    { id: "whatsapp.web.uso", rota: WHATSAPP_WEB, caminho: "Configurações › WhatsApp › WhatsApp Web › instâncias usadas do plano", permissoes: ["settings.whatsapp.view"] },
    { id: "whatsapp.web.instancia", rota: WHATSAPP_WEB, caminho: "Configurações › WhatsApp › WhatsApp Web › card da instância (estado, Ativo e ações)", permissoes: ["settings.whatsapp.view"] },
    { id: "atendimento.nova-conversa.numero", rota: "/{empresa}/atendimento", caminho: "Atendimento › Nova conversa › seletor Enviar pelo número", permissoes: ["conversations.send_template"] },
    { id: "campanhas.whatsapp.numero", rota: "/{empresa}/campanhas/nova", caminho: "Nova campanha › etapa WhatsApp › seletor Número de envio", permissoes: ["campaigns.edit"] },
    // Custos do WhatsApp (ZC-45).
    { id: "whatsapp.custos.filtros", rota: WHATSAPP_COSTS, caminho: "Configurações › WhatsApp › Custos › período e número", permissoes: ["settings.whatsapp.costs.view"] },
    { id: "whatsapp.custos.totais", rota: WHATSAPP_COSTS, caminho: "Configurações › WhatsApp › Custos › custo estimado e custo real na Meta", permissoes: ["settings.whatsapp.costs.view"] },
    { id: "whatsapp.custos.conciliacao", rota: WHATSAPP_COSTS, caminho: "Configurações › WhatsApp › Custos › diferença entre o estimado e o custo real na Meta", permissoes: ["settings.whatsapp.costs.view"] },
    { id: "whatsapp.custos.origens", rota: WHATSAPP_COSTS, caminho: "Configurações › WhatsApp › Custos › consumo por origem", permissoes: ["settings.whatsapp.costs.view"] },
    { id: "whatsapp.custos.limites", rota: WHATSAPP_COSTS, caminho: "Configurações › WhatsApp › Custos › limites mensais", permissoes: ["settings.whatsapp.costs.view"] },
    { id: "whatsapp.custos.definir-limite", rota: WHATSAPP_COSTS, caminho: "Configurações › WhatsApp › Custos › botão Definir limite mensal", permissoes: ["settings.whatsapp.costs.edit"] },
    // Agente Garimpeiro (ZC-50): Configurações › Agente Garimpeiro.
    { id: "marketing.ativo", rota: MARKETING, caminho: "Configurações › Marketing › Geral › interruptor e pendências para ligar", permissoes: ["marketing.view", "marketing.configure"] },
    { id: "marketing.finalidades", rota: MARKETING, caminho: "Configurações › Marketing › Geral › finalidades e textos de autorização", permissoes: ["marketing.view", "marketing.configure"] },
    { id: "marketing.eventos", rota: MARKETING_CONVERSIONS, caminho: "Configurações › Marketing › Conversões › eventos comerciais", permissoes: ["marketing.view", "marketing.configure"] },
    { id: "marketing.evento-novo", rota: MARKETING_CONVERSIONS, caminho: "Configurações › Marketing › Conversões › botão Novo evento", permissoes: ["marketing.configure"] },
    { id: "marketing.meta-ads-vinculos", rota: MARKETING_META_ADS, caminho: "Configurações › Marketing › Meta Ads › vínculos", permissoes: ["marketing.view", "marketing.configure"] },
    { id: "marketing.meta-ads-novo", rota: MARKETING_META_ADS, caminho: "Configurações › Marketing › Meta Ads › botão Novo vínculo", permissoes: ["marketing.configure"] },
    { id: "marketing.meta-vinculos", rota: MARKETING_META, caminho: "Configurações › Marketing › Meta Ads — WhatsApp › vínculos", permissoes: ["marketing.view", "marketing.configure"] },
    { id: "marketing.meta-novo", rota: MARKETING_META, caminho: "Configurações › Marketing › Meta Ads — WhatsApp › botão Novo vínculo", permissoes: ["marketing.configure"] },
    { id: "marketing.sites", rota: MARKETING_SITES, caminho: "Configurações › Marketing › Sites e formulários › lista de sites", permissoes: ["marketing.view", "marketing.configure"] },
    { id: "marketing.site-novo", rota: MARKETING_SITES, caminho: "Configurações › Marketing › Sites e formulários › botão Novo site", permissoes: ["marketing.configure"] },
    { id: "marketing.link-gerador", rota: MARKETING_LINKS, caminho: "Configurações › Marketing › Gerador de links › parâmetros e prévia", permissoes: ["marketing.view", "marketing.configure"] },
    { id: "marketing.google-contas", rota: MARKETING_GOOGLE, caminho: "Configurações › Marketing › Google Ads › contas conectadas", permissoes: ["marketing.view", "marketing.configure", "marketing.manage_sends"] },
    { id: "marketing.google-conectar", rota: MARKETING_GOOGLE, caminho: "Configurações › Marketing › Google Ads › botão Conectar com o Google", permissoes: ["marketing.configure"] },
    { id: "marketing.google-vinculos", rota: MARKETING_GOOGLE, caminho: "Configurações › Marketing › Google Ads › vínculos entre eventos e ações de conversão", permissoes: ["marketing.view", "marketing.configure", "marketing.manage_sends"] },
    { id: "marketing.google-envios", rota: MARKETING_GOOGLE, caminho: "Configurações › Marketing › Google Ads › envios e situação de cada um", permissoes: ["marketing.view", "marketing.manage_sends"] },
    { id: "marketing.google-aplicativo", rota: MARKETING_POLICY, caminho: "Integrações › Marketing › endereço de retorno do aplicativo do Google Ads", permissoes: ["integrations.marketing.view"] },
    { id: "marketing.meta-paginas", rota: MARKETING_LEAD_ADS, caminho: "Configurações › Marketing › Formulários da Meta › páginas conectadas", permissoes: ["marketing.view", "marketing.configure"] },
    { id: "marketing.meta-conectar", rota: MARKETING_LEAD_ADS, caminho: "Configurações › Marketing › Formulários da Meta › botão Conectar página", permissoes: ["marketing.configure"] },
    { id: "marketing.meta-formularios", rota: MARKETING_LEAD_ADS, caminho: "Configurações › Marketing › Formulários da Meta › formulários", permissoes: ["marketing.view", "marketing.configure"] },
    { id: "marketing.meta-estagios", rota: MARKETING_LEAD_ADS, caminho: "Configurações › Marketing › Formulários da Meta › Devolução de estágios à Meta", permissoes: ["marketing.view", "marketing.configure", "marketing.manage_sends"] },
    { id: "marketing.meta-recebimentos", rota: MARKETING_LEAD_ADS, caminho: "Configurações › Marketing › Formulários da Meta › recebimentos", permissoes: ["marketing.view"] },
    { id: "marketing.prazos", rota: MARKETING_POLICY, caminho: "Integrações › Marketing › prazos de autorização e retenção", permissoes: ["integrations.marketing.view"] },
    { id: "garimpeiro.ativo", rota: GARIMPEIRO, caminho: "Configurações › Agente Garimpeiro › interruptor e pendências para ligar", permissoes: ["garimpeiro.view"] },
    { id: "garimpeiro.criterios", rota: GARIMPEIRO, caminho: "Configurações › Agente Garimpeiro › Empresa alvo ideal › critérios e pesos", permissoes: ["garimpeiro.view"] },
    { id: "garimpeiro.minima", rota: GARIMPEIRO, caminho: "Configurações › Agente Garimpeiro › Empresa alvo ideal › pontuação mínima", permissoes: ["garimpeiro.view"] },
    { id: "garimpeiro.coluna", rota: GARIMPEIRO, caminho: "Configurações › Agente Garimpeiro › Empresa alvo ideal › coluna de destino e responsável", permissoes: ["garimpeiro.view"] },
    { id: "garimpeiro.desqualificacao.acao", rota: GARIMPEIRO, caminho: "Configurações › Agente Garimpeiro › Desqualificação › o que fazer com o lead", permissoes: ["garimpeiro.view"] },
    { id: "garimpeiro.motivos", rota: GARIMPEIRO, caminho: "Configurações › Agente Garimpeiro › Desqualificação › motivos", permissoes: ["garimpeiro.view"] },
    { id: "garimpeiro.execucoes", rota: GARIMPEIRO, caminho: "Configurações › Agente Garimpeiro › Execuções", permissoes: ["garimpeiro.view"] },
    { id: "meta.custos.precos", rota: "/administracao/integracoes/meta/custos", caminho: "Integrações › Meta › Custos › preços por mensagem", permissoes: ["integrations.meta.view"] },
    // Custos por agente de IA (ZC-63).
    { id: "ia.custos.filtros", rota: AI_COSTS, caminho: "Integrações › Agentes › Custos por agente › período, agente e empresa", permissoes: ["integrations.ai.view"] },
    { id: "ia.custos.totais", rota: AI_COSTS, caminho: "Integrações › Agentes › Custos por agente › custo de tabela, custo efetivo e economia", permissoes: ["integrations.ai.view"] },
    { id: "ia.custos.agentes", rota: AI_COSTS, caminho: "Integrações › Agentes › Custos por agente › tabela por agente", permissoes: ["integrations.ai.view"] },
    { id: "ia.custos.grafico", rota: AI_COSTS, caminho: "Integrações › Agentes › Custos por agente › custo por dia", permissoes: ["integrations.ai.view"] },
    { id: "ia.custos.divisao", rota: AI_COSTS, caminho: "Integrações › Agentes › Custos por agente › divisão por provedor, modelo, chave/plano e empresa", permissoes: ["integrations.ai.view"] },
    // Central de integrações sobre `@nandobfer/integracoes` (ZC-71).
    { id: "integrations.filters", rota: "/administracao/integracoes", caminho: "Integrações › filtros (busca, origem, situação e configuração)", permissoes: INTEGRATION_VIEW_KEYS },
    { id: "perfix.versao", rota: "/administracao/integracoes/perfix/geral", caminho: "Integrações › Perfix › Geral › versão em uso", permissoes: ["integrations.perfix.view"] },
    { id: "perfix.perfis.globais", rota: "/administracao/integracoes/perfix/perfis", caminho: "Integrações › Perfix › Perfis › perfis globais", permissoes: ["integrations.perfix.view"] },
    { id: "perfix.perfis.empresa", rota: "/administracao/integracoes/perfix/perfis", caminho: "Integrações › Perfix › Perfis › perfis por empresa", permissoes: ["integrations.perfix.view"] },
    { id: "perfix.escopos", rota: "/administracao/integracoes/perfix/escopos", caminho: "Integrações › Perfix › Escopos", permissoes: ["integrations.perfix.view"] },
    { id: "auth.provedores", rota: "/administracao/integracoes/auth/geral", caminho: "Integrações › Autenticação › Geral › provedores de entrada", permissoes: ["integrations.auth.view"] },
    { id: "auth.sessao", rota: "/administracao/integracoes/auth/geral", caminho: "Integrações › Autenticação › Geral › sessão", permissoes: ["integrations.auth.view"] },
    { id: "auth.google", rota: "/administracao/integracoes/auth/google", caminho: "Integrações › Autenticação › Google", permissoes: ["integrations.auth.view"] },
    { id: "auth.recuperacao", rota: "/administracao/integracoes/auth/recuperacao", caminho: "Integrações › Autenticação › Esqueci minha senha", permissoes: ["integrations.auth.view"] },
    { id: "auth.convite", rota: "/administracao/integracoes/auth/convite", caminho: "Integrações › Autenticação › Convite por e-mail", permissoes: ["integrations.auth.view"] },
    { id: "auth.confirmacao", rota: "/administracao/integracoes/auth/confirmacao", caminho: "Integrações › Autenticação › Confirmação de cadastro", permissoes: ["integrations.auth.view"] },
    { id: "exa.onde-usado", rota: "/administracao/integracoes/{id}", caminho: "Integrações › Exa.ai › onde é usado", permissoes: ["integrations.exa.view"] },
    { id: "engramind.memorias", rota: "/administracao/integracoes/engramind/memorias", caminho: "Integrações › Engramind › Memórias", permissoes: ["integrations.engramind.view"] },
]

const BY_ID = new Map(GUIDE_TARGETS.map((target) => [target.id, target]))

export function guideTargetById(id: string): GuideTargetDef | undefined {
    return BY_ID.get(id)
}

/**
 * O alvo vale na rota: a própria rota (ou a tela da aba, ZC-27: os elementos da tela valem em todas as abas dela), o
 * shell de toda tela ou o shell da moldura (empresa ou global).
 */
export function targetAppliesTo(target: GuideTargetDef, padrao: string): boolean {
    if (target.rota === "shell") return true
    if (target.rota === "shell:empresa") return padrao.startsWith("/{empresa}")
    if (target.rota === "shell:global") return !padrao.startsWith("/{empresa}")
    return guideRouteChain(padrao).includes(target.rota)
}

export function targetsForRoute(padrao: string): GuideTargetDef[] {
    return GUIDE_TARGETS.filter((target) => targetAppliesTo(target, padrao))
}

/** Atributo do elemento destacável (`data-guide`), para espalhar no JSX: `<button {...guideTarget("dashboard.filtros")}>`. */
export function guideTarget(id: string): { "data-guide": string } {
    return { [GUIDE_ATTRIBUTE]: id } as { "data-guide": string }
}
