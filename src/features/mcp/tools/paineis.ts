import { z } from "zod"
import { campaignReportQuerySchema, dashboardQuerySchema, salesAgentDashboardQuerySchema, salesAgentSessionsQuerySchema } from "@/features/dashboard/schemas"
import { routeTool, shapeOf, type McpToolDef } from "./define"

/** Dashboard (`dashboard.*`, `sales_agent.view`) e Meu dia (`my_day.view`): espelha `/api/{slug}/dashboard/**` e `/api/{slug}/my-day/who-to-serve`. */

const day = (description: string) =>
    z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/)
        .optional()
        .describe(description)

/** `de`/`ate` como dia (a rota converte para data); só valem com periodo=personalizado. */
const periodDays = {
    de: day("Início do período personalizado (AAAA-MM-DD)"),
    ate: day("Fim do período personalizado (AAAA-MM-DD)"),
}

const dashboardInput = z.object({ ...shapeOf(dashboardQuerySchema), ...periodDays })
const FILTERS = "Filtros: periodo (todo, hoje, 7d, 30d, mes, personalizado com de/ate), campanha[] e filial[]; sempre no escopo da pessoa."

export const dashboardTools: McpToolDef[] = [
    routeTool({
        name: "dashboard_minhas_filas",
        title: "Dashboard: meu dia",
        description: `Aba "Meu dia" do dashboard: as filas e números do dia da pessoa. ${FILTERS}`,
        dominio: "dashboard",
        risco: "read",
        permissoes: ["dashboard.view"],
        input: dashboardInput,
        method: "GET",
        path: "/[slug]/dashboard/my-day",
        load: () => import("@/app/api/[slug]/dashboard/my-day/route"),
    }),
    routeTool({
        name: "dashboard_meus_resultados",
        title: "Dashboard: meus resultados",
        description: `Aba "Meus resultados": vendas, cotações e conversão da pessoa no período. ${FILTERS}`,
        dominio: "dashboard",
        risco: "read",
        permissoes: ["dashboard.view"],
        input: dashboardInput,
        method: "GET",
        path: "/[slug]/dashboard/my-results",
        load: () => import("@/app/api/[slug]/dashboard/my-results/route"),
    }),
    routeTool({
        name: "dashboard_minhas_metas_campanha",
        title: "Dashboard: minhas metas de campanha",
        description: "Metas das campanhas em andamento que têm clientes da carteira da pessoa.",
        dominio: "dashboard",
        risco: "read",
        permissoes: ["dashboard.view"],
        input: z.object({}),
        method: "GET",
        path: "/[slug]/dashboard/my-campaign-goals",
        load: () => import("@/app/api/[slug]/dashboard/my-campaign-goals/route"),
    }),
    routeTool({
        name: "dashboard_time",
        title: "Dashboard: time",
        description: `Aba "Time": desempenho dos vendedores das filiais do escopo. ${FILTERS}`,
        dominio: "dashboard",
        risco: "read",
        permissoes: ["dashboard.team"],
        input: dashboardInput,
        method: "GET",
        path: "/[slug]/dashboard/team",
        load: () => import("@/app/api/[slug]/dashboard/team/route"),
    }),
    routeTool({
        name: "dashboard_resultados",
        title: "Dashboard: resultados",
        description: `Aba "Resultados": vendas, cotações e funil da empresa no escopo. ${FILTERS}`,
        dominio: "dashboard",
        risco: "read",
        permissoes: ["dashboard.results"],
        input: dashboardInput,
        method: "GET",
        path: "/[slug]/dashboard/results",
        load: () => import("@/app/api/[slug]/dashboard/results/route"),
    }),
    routeTool({
        name: "dashboard_base",
        title: "Dashboard: base de clientes",
        description: `Aba "Base": indicadores da base de clientes. ${FILTERS}`,
        dominio: "dashboard",
        risco: "read",
        permissoes: ["dashboard.base"],
        input: dashboardInput,
        method: "GET",
        path: "/[slug]/dashboard/base",
        load: () => import("@/app/api/[slug]/dashboard/base/route"),
    }),
    routeTool({
        name: "dashboard_campanhas",
        title: "Dashboard: campanhas",
        description: `Aba "Campanhas": desempenho consolidado das campanhas. ${FILTERS}`,
        dominio: "dashboard",
        risco: "read",
        permissoes: ["dashboard.campaigns"],
        input: dashboardInput,
        method: "GET",
        path: "/[slug]/dashboard/campaigns",
        load: () => import("@/app/api/[slug]/dashboard/campaigns/route"),
    }),
    routeTool({
        name: "dashboard_relatorio_campanha",
        title: "Dashboard: relatório por campanha",
        description:
            'Aba "Por campanha": relatório de uma campanha já disparada (campanhaId), num recorte de dias (de/ate AAAA-MM-DD, Brasília), filtrado por regional[], filial[] e vendedor[] ("sem" = sem regional/filial/vendedor).',
        dominio: "dashboard",
        risco: "read",
        permissoes: ["dashboard.campaign_report"],
        input: z.object(shapeOf(campaignReportQuerySchema)),
        method: "GET",
        path: "/[slug]/dashboard/campaign-report",
        load: () => import("@/app/api/[slug]/dashboard/campaign-report/route"),
    }),
    routeTool({
        name: "dashboard_agente_vendedor",
        title: "Dashboard: Agente Vendedor",
        description: `Aba "Agente Vendedor": indicadores dos atendimentos do agente, também por motivo de repasse, destino, cotação, segmento e grupo (escopo de filial e carteira). ${FILTERS}`,
        dominio: "dashboard",
        risco: "read",
        permissoes: ["sales_agent.view"],
        input: z.object({ ...shapeOf(salesAgentDashboardQuerySchema), ...periodDays }),
        method: "GET",
        path: "/[slug]/dashboard/sales-agent",
        load: () => import("@/app/api/[slug]/dashboard/sales-agent/route"),
    }),
    routeTool({
        name: "dashboard_agente_vendedor_sessoes",
        title: "Dashboard: atendimentos do Agente Vendedor",
        description: `Lista paginada (page/limit, até 200) dos atendimentos do Agente Vendedor, com os mesmos filtros da aba. ${FILTERS}`,
        dominio: "dashboard",
        risco: "read",
        permissoes: ["sales_agent.view"],
        input: z.object({ ...shapeOf(salesAgentSessionsQuerySchema), ...periodDays }),
        method: "GET",
        path: "/[slug]/dashboard/sales-agent/sessions",
        load: () => import("@/app/api/[slug]/dashboard/sales-agent/sessions/route"),
    }),
]

export const meuDiaTools: McpToolDef[] = [
    routeTool({
        name: "meu_dia_quem_atender",
        title: "Quem atender hoje",
        description: '"Quem atender hoje" do Meu dia: clientes da carteira da pessoa priorizados por motivo e importância. Exige também a permissão da Minha carteira (clients.portfolio), senão 403.',
        dominio: "meu_dia",
        risco: "read",
        permissoes: ["my_day.view"],
        input: z.object({}),
        method: "GET",
        path: "/[slug]/my-day/who-to-serve",
        load: () => import("@/app/api/[slug]/my-day/who-to-serve/route"),
    }),
]
