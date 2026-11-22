import type { PermissionKey } from "@/lib/permissions/catalog"
import type { DashboardTab } from "../schemas"
import { SALES_AGENT_NAME } from "@/features/sales-agent/constants"

/**
 * Abas por papel: Vendedor → Minhas filas, Meus resultados; Gerente → Time, Resultados,
 * Campanhas; Diretoria (e Administrador) → Resultados, Base, Campanhas. Derivado das permissões:
 * quem tem a aba Base é visão de Diretoria; quem tem Time é visão de gestão; os demais, pessoal.
 * "Por campanha" entra no fim da lista de qualquer papel com `dashboard.campaign_report`; depois
 * dela, "Agente Vendedor" (`sales_agent.view`), só quando a empresa usa o agente.
 */
export const TAB_PERMISSION: Record<DashboardTab, PermissionKey> = {
    "meu-dia": "dashboard.view",
    "meus-resultados": "dashboard.view",
    time: "dashboard.team",
    resultados: "dashboard.results",
    base: "dashboard.base",
    campanhas: "dashboard.campaigns",
    "por-campanha": "dashboard.campaign_report",
    "agente-vendedor": "sales_agent.view",
}

export const TAB_LABEL: Record<DashboardTab, string> = {
    // Id `meu-dia` mantido (aba lembrada e links antigos); o nome mudou com a tela Meu dia do menu Vendas (issue #90).
    "meu-dia": "Minhas filas",
    "meus-resultados": "Meus resultados",
    time: "Time",
    resultados: "Resultados",
    base: "Base",
    campanhas: "Campanhas",
    "por-campanha": "Por campanha",
    "agente-vendedor": SALES_AGENT_NAME,
}

function roleTabs(can: (key: PermissionKey) => boolean): DashboardTab[] {
    if (can("dashboard.base")) return (["resultados", "base", "campanhas"] as const).filter((tab) => can(TAB_PERMISSION[tab]))
    if (can("dashboard.team")) return (["time", "resultados", "campanhas"] as const).filter((tab) => can(TAB_PERMISSION[tab]))
    return ["meu-dia", "meus-resultados"]
}

export function dashboardTabs(can: (key: PermissionKey) => boolean, options: { agentInUse?: boolean } = {}): DashboardTab[] {
    if (!can("dashboard.view")) return []
    const tabs = roleTabs(can)
    if (can("dashboard.campaign_report")) tabs.push("por-campanha")
    if (options.agentInUse && can("sales_agent.view")) tabs.push("agente-vendedor")
    return tabs
}

/** Aba inicial: a última escolhida (se ainda permitida) ou a primeira disponível. */
export function initialTab(tabs: readonly DashboardTab[], remembered: string | null): DashboardTab | null {
    if (remembered && (tabs as readonly string[]).includes(remembered)) return remembered as DashboardTab
    return tabs[0] ?? null
}

export const DASHBOARD_TAB_STORAGE_KEY = "crm-dashboard-tab"
