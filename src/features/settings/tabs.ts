import type { ScreenTab } from "@/features/layout/tabs/screen-tabs"
import { SALES_AGENT_NAME } from "@/features/sales-agent/constants"
import { CLASSIFICADOR_TAB_LABELS, CLASSIFICADOR_TABS, type ClassificadorTab } from "@/features/classificador/constants"

/**
 * Abas de Configurações da empresa (ZC-27): cada uma no caminho `/{empresa}/configuracoes/<aba>`, visível pela
 * permissão. Algumas têm sub-abas, também no caminho (`/{empresa}/configuracoes/whatsapp/templates`). Módulo PURO.
 */
export const SETTINGS_TABS = [
    { id: "whatsapp", label: "WhatsApp", permissoes: ["settings.whatsapp.view"] },
    { id: "fontes", label: "Fontes de dados", permissoes: ["settings.datasources.view"] },
    { id: "ficha", label: "Ficha do cliente", permissoes: ["settings.clientprofile.view"] },
    { id: "produtos", label: "Produtos", permissoes: ["settings.products.view"] },
    { id: "dashboards", label: "Dashboards", permissoes: ["settings.dashboards.view"] },
    { id: "metas", label: "Metas", permissoes: ["settings.goals.view"] },
    { id: "publicos", label: "Públicos prontos", permissoes: ["settings.audiences.edit"] },
    { id: "alertas", label: "Alertas", permissoes: ["settings.alerts.view"] },
    { id: "carteira", label: "Carteira", permissoes: ["settings.portfolio.view"] },
    { id: "vendas", label: "Vendas", permissoes: ["settings.sales.view"] },
    { id: "agente", label: SALES_AGENT_NAME, permissoes: ["sales_agent.configure"] },
    { id: "classificador", label: "Agente Classificador", permissoes: ["classificador.configure"] },
] as const satisfies readonly ScreenTab[]

export type SettingsTab = (typeof SETTINGS_TABS)[number]["id"]

/**
 * Sub-abas do WhatsApp; Templates só com número ativo e Custos (ZC-45) com número cadastrado e a chave de custos. ZC-37:
 * `numero` virou `numeros` — o caminho antigo (`/whatsapp/numero`) é sub-aba desconhecida e o `useTabRoute`
 * redireciona para a primeira, "Números da empresa".
 */
export const WHATSAPP_SETTINGS_TABS = [
    { id: "numeros", label: "Números da empresa" },
    { id: "templates", label: "Templates" },
    { id: "custos", label: "Custos", permissoes: ["settings.whatsapp.costs.view"] },
] as const satisfies readonly ScreenTab[]
export type WhatsAppSettingsTab = (typeof WHATSAPP_SETTINGS_TABS)[number]["id"]

/** Sub-abas da Ficha do cliente; a da fonte só com fonte configurada (o rótulo na tela é o nome da fonte). */
export const CLIENT_PROFILE_TABS = [
    { id: "fonte", label: "Campos da fonte" },
    { id: "campos", label: "Campos da empresa" },
    { id: "situacao", label: "Situação de compra" },
] as const satisfies readonly ScreenTab[]
export type ClientProfileSettingsTab = (typeof CLIENT_PROFILE_TABS)[number]["id"]

export const PRODUCT_SETTINGS_TABS = [
    { id: "condicoes", label: "Condições de pagamento" },
    { id: "campos", label: "Atributos do produto" },
] as const satisfies readonly ScreenTab[]
export type ProductSettingsSubTab = (typeof PRODUCT_SETTINGS_TABS)[number]["id"]

export const SALES_AGENT_SETTINGS_TABS = [
    { id: "geral", label: "Geral" },
    { id: "qualificacao", label: "Qualificação" },
    { id: "conhecimento", label: "Conhecimento" },
    { id: "assuntos", label: "Assuntos e passagem" },
    { id: "oportunidades", label: "Oportunidades" },
    { id: "memorias", label: "Memórias" },
    { id: "simulador", label: "Simulador" },
] as const satisfies readonly ScreenTab[]
export type SalesAgentSettingsSubTab = (typeof SALES_AGENT_SETTINGS_TABS)[number]["id"]

export const CLASSIFICADOR_SETTINGS_TABS: readonly ScreenTab<ClassificadorTab>[] = CLASSIFICADOR_TABS.map((id) => ({ id, label: CLASSIFICADOR_TAB_LABELS[id] }))

/** Abas de Configurações que têm sub-abas no caminho. */
export const SETTINGS_SUB_TABS: Partial<Record<SettingsTab, readonly ScreenTab[]>> = {
    whatsapp: WHATSAPP_SETTINGS_TABS,
    ficha: CLIENT_PROFILE_TABS,
    produtos: PRODUCT_SETTINGS_TABS,
    agente: SALES_AGENT_SETTINGS_TABS,
    classificador: CLASSIFICADOR_SETTINGS_TABS,
}

export const settingsPath = (slug: string, tab?: SettingsTab, sub?: string) => `/${slug}/configuracoes${tab ? `/${tab}` : ""}${tab && sub ? `/${sub}` : ""}`
