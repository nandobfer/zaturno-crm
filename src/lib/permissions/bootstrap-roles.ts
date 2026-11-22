/**
 * Cargos iniciais, criados SOMENTE quando a coleção `roles` está vazia. A ordem do array é a
 * hierarquia inicial (índice 0 = topo). Depois do bootstrap, o banco é soberano.
 */

import type { ColorToken } from "@/lib/constants/color-palette"
import { catalog, WILDCARD, type PermissionKey, type PermissionNodeId, type StoredPermission } from "./catalog"
import type { ScopeName } from "./scopes"

export interface BootstrapRoleDef {
    readonly slug: string
    readonly nome: string
    readonly descricao: string
    readonly cor: ColorToken
    readonly escopos: readonly ScopeName[]
    readonly grants: readonly (PermissionNodeId | PermissionKey | typeof WILDCARD)[]
}

export const BOOTSTRAP_ROLES = [
    {
        slug: "admin",
        nome: "Administrador",
        descricao: "Acesso total em todas as empresas, incluindo permissões futuras",
        cor: "vermelho",
        escopos: [],
        grants: [WILDCARD],
    },
    {
        slug: "diretoria",
        nome: "Diretoria",
        descricao: "Visão consolidada da empresa: resultados, base e campanhas",
        cor: "violeta",
        escopos: ["empresa"],
        grants: [
            "dashboard.view",
            "dashboard.results",
            "dashboard.base",
            "dashboard.campaigns",
            "dashboard.campaigns.costs",
            "dashboard.campaign_report",
            "dashboard.ranking",
            "my_day.view",
            // Plano da empresa e consumo (ZC-12, decisão do dono: Admin pelo coringa e Diretoria).
            "company_plan.view",
            "company_plan.manage",
            // Ver e tratar alertas, sem o lote (alerts.bulk_ignore fica com o Gerente, #287).
            "alerts.view",
            "alerts.resolve",
            "funnel.view",
            "funnel.move",
            "funnel.mark_lost",
            "funnel.move_bulk",
            "funnel.mark_lost_bulk",
            "funnel.export",
            "conversations.view",
            "conversations.bolsao",
            "conversations.assign",
            "conversations.reply",
            "conversations.reply_others",
            "clients.view",
            "clients.branch.edit",
            "clients.export",
            "clients.portfolio",
            "clients.portfolio.request",
            "clients.portfolio.request_more",
            "carteiras",
            "agenda",
            "visits.view",
            "visits.team",
            "quotes.view",
            "proposals.view",
            "settings.sales.view",
            "settings.sales.preferences.edit",
            "campaigns.view",
            "campaigns.approve",
            "campaigns.dispatch",
            "campaigns.abort",
            "campaigns.clients",
            "products.view",
            "stock.view",
            "offers.view",
            "settings.dashboards.view",
            "settings.dashboards.edit",
            "settings.goals.view",
            "settings.goals.edit",
            "settings.audiences.edit",
            "settings.alerts.view",
            "configuracoes-whatsapp",
            "configuracoes-carteira",
            "sales_agent.view",
            "garimpeiro.opportunities",
            "garimpeiro.results",
        ],
    },
    {
        slug: "gerente",
        nome: "Gerente",
        descricao: "Gestão das filiais: time, funil, atendimento e campanhas",
        cor: "azul",
        escopos: ["empresa", "filial"],
        grants: [
            "dashboard.view",
            "dashboard.team",
            "dashboard.results",
            "dashboard.campaigns",
            "dashboard.campaign_report",
            "dashboard.ranking",
            "my_day.view",
            "alertas",
            "funil",
            "clientes",
            "carteiras",
            "agenda",
            "visitas",
            "cotacoes",
            "propostas",
            "configuracoes-vendas",
            "settings.sales.preferences.edit",
            "atendimento",
            "campaigns.view",
            "campaigns.edit",
            "campaigns.submit",
            "campaigns.approve",
            "campaigns.dispatch",
            "campaigns.abort",
            "campaigns.clients",
            "products.view",
            "stock.view",
            "offers.view",
            "settings.goals.view",
            "settings.audiences.edit",
            "settings.whatsapp.view",
            "configuracoes-alertas",
            "sales_agent.view",
            "garimpeiro.opportunities",
            "garimpeiro.results",
        ],
    },
    {
        slug: "supervisor",
        nome: "Supervisor",
        descricao: "Supervisão do atendimento das filiais: atribui e transfere conversas",
        cor: "ciano",
        escopos: ["empresa", "filial"],
        grants: [
            "dashboard.view",
            "dashboard.team",
            // Ver e tratar alertas, sem o lote (alerts.bulk_ignore fica com o Gerente, #287).
            "alerts.view",
            "alerts.resolve",
            "funnel.view",
            "funnel.move",
            "funnel.mark_lost",
            "funnel.move_bulk",
            "funnel.mark_lost_bulk",
            "funnel.export",
            "clients.view",
            "clients.portfolio",
            "agenda",
            "visitas",
            "quotes.view",
            "conversations.view",
            "conversations.bolsao",
            "conversations.reply",
            "conversations.reply_others",
            "conversations.take",
            "conversations.send_template",
            "conversations.assign",
            "campaigns.view",
            "products.view",
            "stock.view",
            "offers.view",
        ],
    },
    {
        slug: "vendedor",
        nome: "Vendedor",
        descricao: "Atendimento e funil da própria carteira nas suas filiais",
        cor: "verde",
        escopos: ["empresa", "filial", "carteira"],
        grants: [
            "dashboard.view",
            "dashboard.campaign_report",
            "dashboard.ranking",
            "my_day.view",
            // Ver e tratar alertas, sem o lote (alerts.bulk_ignore fica com o Gerente, #287).
            "alerts.view",
            "alerts.resolve",
            "funnel.view",
            "funnel.create",
            "funnel.move",
            "funnel.mark_lost",
            "clients.view",
            "clients.edit",
            "clients.memories",
            "clients.portfolio",
            // "Pedir para minha carteira" exige "Ver o Bolsão", que o Vendedor de fábrica não tem.
            "clients.portfolio.request_more",
            "agenda.own",
            "visits.view",
            "visits.checkin",
            "cotacoes",
            "propostas",
            "conversations.view",
            "conversations.reply",
            "conversations.take",
            "conversations.send_template",
            "conversations.contact_memories",
            "campaigns.view",
            "campaigns.edit",
            "campaigns.submit",
            "campaigns.clients",
            "products.view",
            "stock.view",
            "offers.view",
            "garimpeiro.opportunities",
        ],
    },
] as const satisfies readonly BootstrapRoleDef[]

export type BootstrapRoleSlug = (typeof BOOTSTRAP_ROLES)[number]["slug"]
export const ADMIN_ROLE_SLUG = "admin" as const satisfies BootstrapRoleSlug

export function getBootstrapRole(slug: string): BootstrapRoleDef | undefined {
    return BOOTSTRAP_ROLES.find((role) => role.slug === slug)
}

export function getBootstrapRolePermissions(slug: string): StoredPermission[] {
    const role = getBootstrapRole(slug)
    return role ? (catalog.resolveGrants(role.grants) as StoredPermission[]) : []
}
