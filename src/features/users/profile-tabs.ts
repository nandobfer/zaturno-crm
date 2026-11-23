import type { ScreenTab } from "@/features/layout/tabs/screen-tabs"

/** Abas de "Meu perfil", cada uma no caminho (`/perfil/seguranca`, ZC-27); o MCP exige `profile.api_token.view`. */
export const PROFILE_SCREEN_TABS = [
    { id: "dados", label: "Dados gerais" },
    { id: "seguranca", label: "Segurança" },
    { id: "mcp", label: "Acesso por agentes (MCP)", permissoes: ["profile.api_token.view"] },
] as const satisfies readonly ScreenTab[]
export type ProfileTab = (typeof PROFILE_SCREEN_TABS)[number]["id"]

/** Caminho do perfil ou de uma aba dele. */
export const profilePath = (tab?: ProfileTab) => `/perfil${tab ? `/${tab}` : ""}`
